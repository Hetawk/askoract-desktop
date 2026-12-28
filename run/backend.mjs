#!/usr/bin/env node
/**
 * Cross-platform backend launcher.
 * Resolves a Python interpreter and runs scripts/run_backend.py, which loads
 * allowlisted keys from desktop/.env then the parent .env. Never prints secrets.
 *
 * Extra args are forwarded (e.g. --check-config, --migrate).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const forward = process.argv.slice(2);
const isWin = process.platform === "win32";
const script = path.join(root, "scripts", "run_backend.py");
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: "1" };

/**
 * @param {{ rootDir?: string, platform?: string, existsSync?: (p: string) => boolean }} [opts]
 * @returns {{ command: string, args: string[] }[]}
 */
export function pythonCandidates({
  rootDir = root,
  platform = process.platform,
  existsSync = fs.existsSync,
} = {}) {
  const pathImpl = platform === "win32" ? path.win32 : path.posix;
  const isWindows = platform === "win32";
  const venvUnix = pathImpl.join(rootDir, "..", ".venv", "bin", "python");
  const venvWin = pathImpl.join(rootDir, "..", ".venv", "Scripts", "python.exe");
  const localUnix = pathImpl.join(rootDir, ".venv", "bin", "python");
  const localWin = pathImpl.join(rootDir, ".venv", "Scripts", "python.exe");
  const ordered = isWindows
    ? [venvWin, localWin, venvUnix, localUnix]
    : [venvUnix, localUnix, venvWin, localWin];
  const fromVenv = ordered.find((candidate) => existsSync(candidate)) ?? null;

  /** @type {{ command: string, args: string[] }[]} */
  const candidates = [];
  if (fromVenv) {
    candidates.push({ command: fromVenv, args: [] });
  }
  if (isWindows) {
    candidates.push({ command: "py", args: ["-3"] });
    candidates.push({ command: "python", args: [] });
    candidates.push({ command: "python3", args: [] });
  } else {
    candidates.push({ command: "python3", args: [] });
    candidates.push({ command: "python", args: [] });
  }
  return candidates;
}

function runPython(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, [...args, script, ...forward], {
      cwd: root,
      stdio: "inherit",
      env,
      shell: false,
    });
    // Pass stop signals on, so the API and its SSH tunnel never outlive us.
    const forwardSignal = (signal) => {
      if (child.exitCode === null) child.kill(signal);
    };
    const onTerm = () => forwardSignal("SIGTERM");
    const onInt = () => forwardSignal("SIGINT");
    process.on("SIGTERM", onTerm);
    process.on("SIGINT", onInt);
    const release = () => {
      process.off("SIGTERM", onTerm);
      process.off("SIGINT", onInt);
    };
    child.on("error", (error) => {
      release();
      resolve({ kind: "error", error });
    });
    child.on("exit", release);
    child.on("exit", (code, signal) => {
      resolve({ kind: "exit", code, signal });
    });
  });
}

async function main() {
  const candidates = pythonCandidates();
  for (const candidate of candidates) {
    const result = await runPython(candidate.command, candidate.args);
    if (result.kind === "error") {
      if (result.error && result.error.code === "ENOENT") {
        continue;
      }
      console.error(result.error?.message || result.error);
      process.exit(1);
    }
    if (result.signal) process.exit(1);
    process.exit(result.code ?? 1);
  }

  console.error(
    "No Python interpreter found. Create ../.venv or install Python 3.10+.",
  );
  process.exit(1);
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  main();
}

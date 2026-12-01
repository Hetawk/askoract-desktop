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

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/** @returns {{ command: string, args: string[] }[]} */
function pythonCandidates() {
  const venvUnix = path.join(root, "..", ".venv", "bin", "python");
  const venvWin = path.join(root, "..", ".venv", "Scripts", "python.exe");
  const localUnix = path.join(root, ".venv", "bin", "python");
  const localWin = path.join(root, ".venv", "Scripts", "python.exe");
  const fromVenv = firstExisting(
    isWin
      ? [venvWin, localWin, venvUnix, localUnix]
      : [venvUnix, localUnix, venvWin, localWin],
  );

  /** @type {{ command: string, args: string[] }[]} */
  const candidates = [];
  if (fromVenv) {
    candidates.push({ command: fromVenv, args: [] });
  }
  if (isWin) {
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
    child.on("error", (error) => {
      resolve({ kind: "error", error });
    });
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

main();

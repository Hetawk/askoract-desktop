/**
 * First-run setup for `./commands` / `npm run acuract`.
 *
 * Installs only project-local dependencies, and says so first:
 *   - JavaScript packages into desktop/node_modules (npm ci)
 *   - the AskOrAct API into ../.venv (python venv + pip install)
 * System tools (Rust, CMake, Xcode tools) are never installed here; the doctor
 * report prints the fix and `./commands setup` asks before installing them.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildSetupPlan } from "./doctor.mjs";

/** @returns {Promise<number>} */
function execInherited(command, args, { cwd, shell = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: "inherit", shell });
    child.on("error", () => resolve(1));
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

/** True when the local Tauri and Vite commands are missing. */
export function nodeModulesMissing({
  rootDir,
  platform = process.platform,
  existsSync = fs.existsSync,
}) {
  const bin = path.join(rootDir, "node_modules", ".bin");
  const suffix = platform === "win32" ? ".cmd" : "";
  return !["tauri", "vite"].every((name) => existsSync(path.join(bin, name + suffix)));
}

/**
 * @returns {Promise<{ ok: boolean, installed: boolean }>}
 */
export async function ensureNodeModules({
  rootDir,
  platform = process.platform,
  existsSync = fs.existsSync,
  exec = execInherited,
  log = console.log,
}) {
  if (!nodeModulesMissing({ rootDir, platform, existsSync })) {
    return { ok: true, installed: false };
  }
  log("JavaScript dependencies are missing. Installing them now (npm ci)...");
  const code = await exec("npm", ["ci"], { cwd: rootDir, shell: platform === "win32" });
  if (code !== 0) {
    log("npm ci failed. Check the network, then run `npm ci` in this folder.");
    return { ok: false, installed: false };
  }
  return { ok: true, installed: true };
}

/**
 * Create ../.venv and install the API when the doctor found Python but not the API.
 *
 * @returns {Promise<{ ok: boolean, installed: boolean }>}
 */
export async function ensurePythonApi(
  report,
  { rootDir, exec = execInherited, log = console.log, plan = buildSetupPlan },
) {
  const check = report.checks.find((item) => item.id === "python");
  if (!check || check.status === "PASS") {
    return { ok: true, installed: false };
  }
  const step = plan(report, { rootDir }).find((item) => item.id === "python-venv");
  if (!step) {
    log(`Python 3.10+ is needed for the local API. ${check.fix ?? ""}`.trim());
    return { ok: false, installed: false };
  }
  log("The local AskOrAct API is not installed. Setting it up now:");
  log(`  ${step.display}`);
  for (const part of [step, step.postStep].filter(Boolean)) {
    const code = await exec(part.command, part.args, { cwd: rootDir, shell: false });
    if (code !== 0) {
      log("Python setup failed. Run the command above by hand to see the error.");
      return { ok: false, installed: false };
    }
  }
  return { ok: true, installed: true };
}

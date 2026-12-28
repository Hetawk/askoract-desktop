/**
 * macOS: run AskOrAct as a real app bundle.
 *
 * A bare `tauri dev` binary has no identity of its own, so macOS ties camera
 * and microphone access to the terminal that started it and never lists
 * "AskOrAct Desktop" in Privacy & Security. A bundle opened through
 * LaunchServices is asked under its own name and appears in that list.
 */
import { spawn } from "node:child_process";
import path from "node:path";

export const MAC_APP_NAME = "AskOrAct Desktop";
const NO_UPDATER_ARTIFACTS = JSON.stringify({
  bundle: { createUpdaterArtifacts: false },
});

export function macAppPath(cargoTargetDir) {
  return path.join(cargoTargetDir, "debug", "bundle", "macos", `${MAC_APP_NAME}.app`);
}

/** Should the launcher open the bundle instead of the hot-reload dev window? */
export function useMacAppBundle({ platform = process.platform, args, frontend }) {
  return platform === "darwin" && frontend === "tauri" && !args.includes("--hot");
}

/** Build steps, in order. Pure, so it can be unit-tested. */
export function macAppBuildSteps(cargoTargetDir) {
  const app = macAppPath(cargoTargetDir);
  return [
    {
      label: "Building the app bundle (about 2 minutes the first time)...",
      command: "npm",
      args: ["run", "tauri", "--", "build", "--debug", "--bundles", "app", "--config", NO_UPDATER_ARTIFACTS],
    },
    {
      // Local ad-hoc signature so macOS files permissions under com.askoract.desktop.
      label: "Signing the local app bundle (ad hoc, this Mac only)...",
      command: "codesign",
      args: ["--force", "--deep", "--sign", "-", app],
    },
  ];
}

function exec(command, args, { cwd, env, stdio = "inherit" } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, stdio });
    child.on("error", () => resolve(1));
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

/** @returns {Promise<string | null>} the bundle path, or null when a step failed */
export async function buildMacApp({ rootDir, cargoTargetDir, env, run = exec, log = console.log }) {
  for (const step of macAppBuildSteps(cargoTargetDir)) {
    log(step.label);
    const code = await run(step.command, step.args, { cwd: rootDir, env });
    if (code !== 0) return null;
  }
  return macAppPath(cargoTargetDir);
}

export function printMacPermissionTip(log = console.log) {
  log(
    `Camera and microphone: macOS asks once, under the name "${MAC_APP_NAME}". Click Allow.`,
  );
  log(
    `  To change it later: System Settings > Privacy & Security > Camera (and Microphone) > switch on "${MAC_APP_NAME}", then reopen the app.`,
  );
}

/** Open the bundle and wait until the user quits it. */
export function openMacApp(appPath, { env, run = exec } = {}) {
  return run("open", ["-W", "-n", appPath], { env });
}

/** Quit only the copy this launcher opened (matched by its full path). */
export function quitMacApp(appPath) {
  const binary = path.join(appPath, "Contents", "MacOS");
  try {
    spawn("pkill", ["-f", binary], { stdio: "ignore" });
  } catch {
    // Best-effort cleanup only.
  }
}

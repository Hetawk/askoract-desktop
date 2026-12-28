#!/usr/bin/env node
/**
 * Unified cross-platform desktop entry (launch + doctor + setup + build + backend).
 *
 * Same invocation on Windows, macOS, and Linux (root stubs → this file):
 *   ./commands                 Start API + native Tauri window when ready (else Vite fallback + doctor report)
 *   ./commands dev [flags]     Same as default
 *   ./commands doctor          Run preflight doctor checklist (PASS / MISSING + exact fix commands)
 *   ./commands setup [--yes]   Run safe guided setup for missing items (never auto-installs without confirmation)
 *   ./commands build           Release installer
 *   ./commands backend [args]  API only
 *   ./commands check           Frontend typecheck + test + build
 *   ./commands clean           Clean development Rust build cache (src-tauri/target/dev)
 *   ./commands --help          Help
 *
 * Dev flags: --web | --vite | --tauri
 * Also: npm run start → node run/commands.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatDoctorReport,
  runDoctorSetup,
  runPreflightDoctor,
} from "./doctor.mjs";
import { ensureNodeModules, ensurePythonApi } from "./bootstrap.mjs";
import { formatSparkReport, waitForSpark } from "./spark.mjs";
import {
  buildMacApp,
  openMacApp,
  printMacPermissionTip,
  quitMacApp,
  useMacAppBundle,
} from "./macApp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const isWin = process.platform === "win32";

const HEALTH_URL = "http://127.0.0.1:8765/health";
const VITE_HOST = "127.0.0.1";
const VITE_PORT = 1420;
const VITE_URL = `http://${VITE_HOST}:${VITE_PORT}`;
const READY_TIMEOUT_MS = 30_000;

/** @type {import('node:child_process').ChildProcess | null} */
let backendChild = null;
/** The window/Vite process tree this launcher started (own process group on POSIX). */
/** @type {import('node:child_process').ChildProcess | null} */
let frontendChild = null;
let cleaningUp = false;
/** Path of the macOS app bundle this launcher opened, if any. */
/** @type {string | null} */
let openedMacApp = null;
/** @type {string | null} */
let tempTauriConfigPath = null;

function printHelp() {
  console.log(`AskOrAct Desktop — ./commands

Usage (same on Windows, macOS, and Linux):
  ./commands                 Install missing local deps, open the Spark tunnel, start the API
                             and the native window (else Vite fallback + doctor)
  ./commands dev [flags]     Same as default
  ./commands doctor [--json] Check Node, Python/API, Rust, libclang, MSVC/C++, CMake, WebView2, Whisper model
  ./commands setup [--yes]   Guided setup for missing items (prompts unless --yes is passed)
  ./commands build           Build the Tauri release installer
  ./commands backend [args]  Start the local API only
  ./commands check           npm run check (typecheck + test + build)
  ./commands clean           Remove the development Rust build cache (src-tauri/target/dev)
  ./commands help            Show this help

Dev flags:
  --tauri                    Force native Tauri window (fails with doctor report if prerequisites are missing)
  --rebuild                  macOS: rebuild the app bundle even when nothing changed
  --hot                      Developers: hot-reload dev window (tauri dev). On macOS the default is a
                             real app bundle, so camera/microphone are asked under "AskOrAct Desktop"
  --web, --vite              Force browser Vite UI at http://127.0.0.1:1420 (API on :8765)
  --doctor                   Alias for ./commands doctor
  --setup                    Alias for ./commands setup (combine with --yes to confirm installs)

Backend examples:
  ./commands backend
  ./commands backend --check-config
  ./commands backend --migrate

Production users:
  Install the packaged desktop app from GitHub Releases or the website Download page.

npm aliases:
  npm run acuract            → ./commands (one command: set up, tunnel, API, window)
  npm run start              → ./commands
  npm run start:vite         → ./commands --vite
  npm run start:tauri        → ./commands --tauri
  npm run backend            → ./commands backend
  npm run build:installer    → ./commands build
`);
}

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: root,
      // A separate process group must not read the terminal (it would be suspended).
      stdio: options.owned && !isWin ? ["ignore", "inherit", "inherit"] : "inherit",
      env: { ...process.env, ...options.env },
      shell: Boolean(options.shell),
      // Own process group, so cleanup can stop the whole tree (npm → tauri → app, Vite).
      detached: Boolean(options.owned) && !isWin,
    });
    if (options.owned) frontendChild = child;
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (frontendChild === child) frontendChild = null;
      if (signal && cleaningUp) {
        resolve(0);
        return;
      }
      if (signal) {
        reject(new Error(`Process killed by signal ${signal}`));
        return;
      }
      resolve(code ?? 1);
    });
  });
}

function runNodeScript(scriptName, forwardArgs) {
  return run(process.execPath, [path.join(root, "run", scriptName), ...forwardArgs]);
}

function httpGetText(url, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const request = http.get(url, { timeout: timeoutMs }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        resolve({ ok: true, statusCode: response.statusCode ?? 0, body });
      });
    });
    request.on("error", () => resolve({ ok: false, statusCode: 0, body: "" }));
    request.on("timeout", () => {
      request.destroy();
      resolve({ ok: false, statusCode: 0, body: "" });
    });
  });
}

function tcpPortListening(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.on("connect", () => finish(true));
    socket.on("timeout", () => finish(false));
    socket.on("error", () => finish(false));
  });
}

export function classifyApiHealth(response) {
  if (
    !response.ok ||
    response.statusCode < 200 ||
    response.statusCode >= 300 ||
    !/"ok"\s*:\s*true/.test(response.body) ||
    !/"clinical_readiness"\s*:\s*false/.test(response.body)
  ) {
    return "unavailable";
  }
  // Older APIs could fall back to the paid endpoint; only reuse one that
  // defaults to our Spark models and can report their status.
  return /"feedback_model_selection_supported"\s*:\s*true/.test(response.body) &&
    /"feedback_model_status_supported"\s*:\s*true/.test(response.body)
    ? "ready"
    : "outdated";
}

function localApiStatus() {
  return httpGetText(HEALTH_URL, 1000).then(classifyApiHealth);
}

export function apiIsReady() {
  return localApiStatus().then((status) => status === "ready");
}

/**
 * Inspect whether port 1420 is free, serving AskOrAct Vite, or occupied by something else.
 * Pure & dependency-injected for unit tests.
 *
 * @param {{
 *   probeHttp?: (url: string) => Promise<{ ok: boolean, statusCode: number, body: string }>,
 *   probeTcp?: (host: string, port: number) => Promise<boolean>,
 * }} [deps]
 * @returns {Promise<"free" | "askoract" | "occupied">}
 */
export async function inspectVitePort(deps = {}) {
  const probeHttp = deps.probeHttp ?? ((url) => httpGetText(url, 1200));
  const probeTcp = deps.probeTcp ?? ((host, port) => tcpPortListening(host, port, 500));

  const modelEndpoint = await probeHttp(`${VITE_URL}/__askoract/whisper-model/status`);
  if (
    modelEndpoint.ok &&
    modelEndpoint.statusCode === 200 &&
    /"installedPath"\s*:/.test(modelEndpoint.body) &&
    /"phase"\s*:/.test(modelEndpoint.body)
  ) {
    return "askoract";
  }

  const rootPage = await probeHttp(`${VITE_URL}/`);
  if (
    rootPage.ok &&
    rootPage.statusCode >= 200 &&
    rootPage.statusCode < 400 &&
    /AskOrAct/i.test(rootPage.body)
  ) {
    return "askoract";
  }

  if (
    (await probeTcp("127.0.0.1", VITE_PORT)) ||
    (await probeTcp("::1", VITE_PORT))
  ) {
    return "occupied";
  }
  return "free";
}

async function waitForApiReady() {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await apiIsReady()) return true;
    if (backendChild && backendChild.exitCode !== null) {
      return false;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return apiIsReady();
}

function startBackend() {
  const launcher = path.join(root, "run", "backend.mjs");
  backendChild = spawn(process.execPath, [launcher], {
    cwd: root,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
    detached: false,
  });
  backendChild.on("error", (error) => {
    console.error(error.message);
  });
}

function stopOwnedBackend() {
  if (!backendChild || backendChild.killed) {
    backendChild = null;
    return;
  }
  try {
    if (backendChild.exitCode === null) {
      if (isWin) {
        spawn("taskkill", ["/pid", String(backendChild.pid), "/T", "/F"], {
          stdio: "ignore",
          shell: true,
        });
      } else {
        backendChild.kill("SIGTERM");
      }
    }
  } catch {
    // Best-effort cleanup only.
  } finally {
    backendChild = null;
  }
}

function stopOwnedFrontend() {
  const child = frontendChild;
  frontendChild = null;
  if (!child || child.exitCode !== null || !child.pid) return;
  try {
    if (isWin) {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        shell: true,
      });
    } else {
      process.kill(-child.pid, "SIGTERM");
    }
  } catch {
    // Best-effort cleanup only.
  }
}

function removeTempTauriConfig() {
  if (!tempTauriConfigPath) return;
  try {
    fs.unlinkSync(tempTauriConfigPath);
  } catch {
    // ignore
  } finally {
    tempTauriConfigPath = null;
  }
}

function cleanup() {
  if (cleaningUp) return;
  cleaningUp = true;
  if (openedMacApp) {
    quitMacApp(openedMacApp);
    openedMacApp = null;
  }
  stopOwnedFrontend();
  stopOwnedBackend();
  removeTempTauriConfig();
}

/**
 * Decide whether dev mode launches Tauri or browser Vite.
 * Pure & unit-tested.
 *
 * @param {{ args: string[], tauriReady: boolean }} opts
 * @returns {{ ok: true, frontend: "tauri" | "vite", fallback: boolean } | { ok: false, error: string, printDoctor: boolean }}
 */
export function decideFrontend({ args, tauriReady }) {
  const wantTauri = args.includes("--tauri");
  const wantWeb = args.includes("--web") || args.includes("--vite");

  if (wantTauri && wantWeb) {
    return {
      ok: false,
      error: "Choose either --tauri or --web / --vite, not both.",
      printDoctor: false,
    };
  }
  if (wantTauri) {
    if (!tauriReady) {
      return {
        ok: false,
        error:
          "Cannot start native Tauri window (--tauri) because required prerequisites are missing.",
        printDoctor: true,
      };
    }
    return { ok: true, frontend: "tauri", fallback: false };
  }
  if (wantWeb) {
    return { ok: true, frontend: "vite", fallback: false };
  }
  if (tauriReady) {
    return { ok: true, frontend: "tauri", fallback: false };
  }
  return { ok: true, frontend: "vite", fallback: true };
}

/**
 * Config override JSON merged by `tauri dev --config <file>` when reusing an active Vite server.
 */
export function buildTauriReuseViteConfig() {
  return {
    build: {
      beforeDevCommand: null,
      devUrl: VITE_URL,
    },
  };
}

/**
 * Inject Vite surface so browser tabs know whether capture is intentional --web
 * or a shared Tauri-dev URL that must not auto-lock the camera.
 *
 * @param {"tauri" | "vite"} frontend
 */
export function buildCaptureSurfaceEnv(frontend) {
  return {
    VITE_ASKORACT_SURFACE: frontend === "vite" ? "web" : "tauri-dev",
  };
}

export function printCameraOwnershipTip(frontend) {
  if (frontend === "tauri") {
    console.log(
      `Camera: use the native AskOrAct window. Avoid opening ${VITE_URL} in Cursor/browser while the desktop app needs the camera — a preview tab can lock the device.`,
    );
    return;
  }
  console.log(
    `Camera: browser --web mode may use the camera on ${VITE_URL}. Close that tab before starting the native window if the camera stays busy.`,
  );
}

function writeTempTauriReuseConfig() {
  const filePath = path.join(
    os.tmpdir(),
    `askoract-tauri-reuse-${process.pid}-${Date.now()}.json`,
  );
  fs.writeFileSync(
    filePath,
    JSON.stringify(buildTauriReuseViteConfig(), null, 2),
    "utf8",
  );
  tempTauriConfigPath = filePath;
  return filePath;
}

function holdUntilSignal() {
  return new Promise((resolve) => {
    const keepAlive = setInterval(() => {}, 60_000);
    const done = () => {
      clearInterval(keepAlive);
      resolve(0);
    };
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
  });
}

/**
 * @param {string[]} args
 */
async function runDev(args) {
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(143);
  });
  // Closing the terminal window (double-click launchers) must stop the API too.
  process.on("SIGHUP", () => {
    cleanup();
    process.exit(129);
  });

  const nodeSetup = await ensureNodeModules({ rootDir: root });
  if (!nodeSetup.ok) process.exit(1);
  let doctor = await runPreflightDoctor({ rootDir: root });
  const pythonSetup = await ensurePythonApi(doctor, { rootDir: root });
  if (pythonSetup.installed) {
    doctor = await runPreflightDoctor({ rootDir: root });
  }
  const decision = decideFrontend({ args, tauriReady: doctor.tauriReady });
  if (!decision.ok) {
    if (decision.printDoctor) {
      console.log(formatDoctorReport(doctor));
      console.log("");
    }
    console.error(decision.error);
    process.exit(1);
  }

  let startedOwnedBackend = false;
  const existingApiStatus = await localApiStatus();
  if (existingApiStatus === "ready") {
    console.log("Reusing the local AskOrAct feedback API (http://127.0.0.1:8765).");
  } else if (existingApiStatus === "outdated") {
    console.error(
      "An older AskOrAct API is using port 8765 and does not default to the Spark models. Stop that API process, then relaunch; this app will not send a transcript to it.",
    );
    process.exit(1);
  } else {
    console.log("Starting the local AskOrAct feedback API...");
    startBackend();
    startedOwnedBackend = true;
    const ready = await waitForApiReady();
    if (!ready) {
      const exitedEarly =
        backendChild !== null && backendChild.exitCode !== null;
      cleanup();
      console.error(
        exitedEarly
          ? "The feedback API stopped before becoming ready."
          : "The feedback API did not become ready within 30 seconds.",
      );
      const pythonCheck = doctor.checks.find((c) => c.id === "python");
      if (pythonCheck?.status === "MISSING" && pythonCheck.fix) {
        console.error(`Python API fix: ${pythonCheck.fix}`);
      }
      process.exit(1);
    }
  }

  // Report Spark status when it is known, without holding up the window.
  void waitForSpark().then((payload) => {
    for (const line of formatSparkReport(payload)) {
      console.log(line);
    }
  });

  const cargoTargetDev = path.join(root, "src-tauri", "target", "dev");
  const captureSurfaceEnv = buildCaptureSurfaceEnv(decision.frontend);
  const tauriEnv = {
    ...doctor.envOverrides,
    ...captureSurfaceEnv,
    CARGO_TARGET_DIR: cargoTargetDev,
  };

  let exitCode = 1;
  try {
    const portState = await inspectVitePort();
    printCameraOwnershipTip(decision.frontend);

    if (useMacAppBundle({ args, frontend: decision.frontend })) {
      const appPath = await buildMacApp({
        rootDir: root,
        cargoTargetDir: cargoTargetDev,
        env: { ...process.env, ...tauriEnv },
        force: args.includes("--rebuild"),
      });
      if (!appPath) {
        console.error(
          "The app bundle could not be built. Read the lines above, or try the hot-reload window: ./commands --hot",
        );
        process.exit(1);
      }
      printMacPermissionTip();
      console.log("Opening AskOrAct Desktop. Quit the app (Cmd+Q) to stop everything.");
      openedMacApp = appPath;
      exitCode = await openMacApp(appPath);
      openedMacApp = null;
    } else if (decision.frontend === "tauri") {
      if (portState === "occupied") {
        console.error(
          `Port ${VITE_PORT} is already in use by another process (strictPort=true). Free port ${VITE_PORT} and retry.`,
        );
        process.exit(1);
      }

      if (doctor.envOverrides.LIBCLANG_PATH) {
        console.log(`Using LIBCLANG_PATH=${doctor.envOverrides.LIBCLANG_PATH}`);
      }
      const modelCheck = doctor.checks.find((c) => c.id === "whisperModel");
      if (modelCheck?.status === "PASS") {
        console.log(`Whisper model: ${modelCheck.detail}`);
      } else {
        console.log(
          "Whisper model not yet installed (install in the Voice panel or run: node scripts/whisper-model.mjs install).",
        );
      }

      const tauriArgs = ["run", "tauri", "--", "dev"];
      if (portState === "askoract") {
        console.log(
          `Reusing running Vite dev server at ${VITE_URL}; launching native Tauri window...`,
        );
        console.log(
          "If that Vite server was opened in a browser/Cursor preview with the camera on, close the preview tab so the native window can claim the camera.",
        );
        tauriArgs.push("--config", writeTempTauriReuseConfig());
      } else {
        console.log(`Starting native Tauri app + Vite (${VITE_URL})...`);
      }

      exitCode = await run("npm", tauriArgs, {
        env: tauriEnv,
        shell: isWin,
        owned: true,
      });
    } else {
      if (decision.fallback) {
        console.log("");
        console.log(formatDoctorReport(doctor));
        console.log("");
        console.log(
          `Falling back to browser Vite preview (${VITE_URL}). Fix the MISSING prerequisites above or run ./commands --setup for the native Tauri window.`,
        );
        console.log(
          "For production end-users, install the packaged app from GitHub Releases or the Download page.",
        );
        console.log("");
      }

      if (portState === "occupied") {
        console.error(
          `Port ${VITE_PORT} is already in use by another process (strictPort=true). Free port ${VITE_PORT} and retry.`,
        );
        process.exit(1);
      }

      if (portState === "askoract") {
        console.log(
          `Reusing running Vite UI at ${VITE_URL} (backend on :8765).`,
        );
        if (startedOwnedBackend) {
          console.log(
            "Keeping the newly started feedback API alive. Press Ctrl+C to stop the API.",
          );
          exitCode = await holdUntilSignal();
        } else {
          exitCode = 0;
        }
      } else {
        console.log(`Starting Vite UI at ${VITE_URL} (backend on :8765)...`);
        if (doctor.tauriReady) {
          console.log(
            "Tauri prerequisites are ready. For the native Tauri window, run: ./commands (or ./commands --tauri)",
          );
        }
        exitCode = await run("npm", ["run", "dev"], {
          env: captureSurfaceEnv,
          shell: isWin,
          owned: true,
        });
      }
    }
  } finally {
    cleanup();
  }
  process.exit(exitCode);
}

/**
 * Parse CLI args into a normalized command + forwarded flags.
 * Pure & unit-tested.
 *
 * @param {string[]} args
 */
export function parseArgv(args) {
  if (args.length === 0) {
    return { command: "dev", forward: [] };
  }

  const head = args[0];
  if (head === "help" || head === "--help" || head === "-h") {
    return { command: "help", forward: [] };
  }
  if (head === "doctor" || head === "--doctor") {
    return { command: "doctor", forward: args.slice(1) };
  }
  if (head === "setup" || head === "--setup") {
    return { command: "setup", forward: args.slice(1) };
  }
  if (
    head === "dev" ||
    head === "build" ||
    head === "backend" ||
    head === "check" ||
    head === "clean"
  ) {
    return { command: head, forward: args.slice(1) };
  }
  // Flags-only (e.g. ./commands --vite, ./commands --web, ./commands --tauri) → default launch
  if (head.startsWith("-")) {
    if (args.includes("--doctor")) {
      return { command: "doctor", forward: args.filter((a) => a !== "--doctor") };
    }
    if (args.includes("--setup")) {
      return { command: "setup", forward: args.filter((a) => a !== "--setup") };
    }
    return { command: "dev", forward: args };
  }

  return { command: "unknown", forward: args, unknown: head };
}

async function runCleanDevCache() {
  const cargoTargetDev = path.join(root, "src-tauri", "target", "dev");
  if (!fs.existsSync(cargoTargetDev)) {
    console.log("Development Rust build cache is already clean.");
    return 0;
  }
  const code = await run(
    "cargo",
    ["clean", "--manifest-path", path.join(root, "src-tauri", "Cargo.toml")],
    { env: { CARGO_TARGET_DIR: cargoTargetDev }, shell: isWin },
  );
  if (code === 0) {
    console.log("Removed development Rust build cache (src-tauri/target/dev).");
  }
  return code;
}

async function main() {
  const { command, forward, unknown } = parseArgv(argv);

  if (command === "help") {
    printHelp();
    return;
  }
  if (command === "unknown") {
    console.error(`Unknown command: ${unknown}`);
    printHelp();
    process.exit(1);
  }
  if (command === "doctor") {
    if (forward.includes("--help") || forward.includes("-h")) {
      console.log(
        "Usage: ./commands doctor [--json]\nChecks Tauri, Python API, and Whisper model prerequisites.",
      );
      return;
    }
    const report = await runPreflightDoctor({ rootDir: root });
    if (forward.includes("--json")) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatDoctorReport(report));
    }
    process.exit(report.tauriReady && report.apiReady && report.modelReady ? 0 : 1);
  }
  if (command === "setup") {
    if (forward.includes("--help") || forward.includes("-h")) {
      console.log(
        "Usage: ./commands setup [--yes|-y]\nChecks prerequisites and installs missing safe items after confirmation.",
      );
      return;
    }
    const report = await runPreflightDoctor({ rootDir: root });
    const yes = forward.includes("--yes") || forward.includes("-y");
    const code = await runDoctorSetup(report, { rootDir: root, yes });
    process.exit(code);
  }
  if (command === "clean") {
    const code = await runCleanDevCache();
    process.exit(code);
  }
  if (command === "check") {
    if (forward.includes("--help") || forward.includes("-h")) {
      console.log("Usage: ./commands check\nRuns: npm run check (typecheck + test + build).");
      return;
    }
    const code = await run("npm", ["run", "check", ...forward], { shell: isWin });
    process.exit(code);
  }
  if (command === "build") {
    if (forward.includes("--help") || forward.includes("-h")) {
      console.log(`Usage: ./commands build

Builds the Tauri release installer via run/build.mjs.
After a successful build, press Enter in that terminal to clean generated
outputs (or Ctrl+C to keep them).`);
      return;
    }
    const code = await runNodeScript("build.mjs", forward);
    process.exit(code);
  }
  if (command === "backend") {
    if (forward.includes("--help") || forward.includes("-h")) {
      console.log(`Usage: ./commands backend [args]

Starts the local AskOrAct feedback API (run/backend.mjs).
Common args: --check-config, --migrate`);
      return;
    }
    const code = await runNodeScript("backend.mjs", forward);
    process.exit(code);
  }

  // default: dev
  if (forward.includes("--help") || forward.includes("-h")) {
    printHelp();
    return;
  }
  await runDev(forward);
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    cleanup();
    process.exit(1);
  });
}

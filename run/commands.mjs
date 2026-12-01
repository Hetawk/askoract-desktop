#!/usr/bin/env node
/**
 * Unified cross-platform desktop entry (launch + build + backend).
 *
 * Same invocation on Windows, macOS, and Linux (root stubs → this file):
 *   ./commands              Start API + UI (default)
 *   ./commands dev          Same as default
 *   ./commands build        Release installer
 *   ./commands backend      API only
 *   ./commands check        Frontend typecheck + test + build
 *   ./commands --help       Help
 *
 * Dev flags: --vite | --tauri
 * Also: npm run start → node run/commands.mjs
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const isWin = process.platform === "win32";

const HEALTH_URL = "http://127.0.0.1:8765/health";
const READY_TIMEOUT_MS = 30_000;

/** @type {import('node:child_process').ChildProcess | null} */
let backendChild = null;
let appStarted = false;
let cleaningUp = false;

function printHelp() {
  console.log(`AskOrAct Desktop — ./commands

Usage (same on Windows, macOS, and Linux):
  ./commands                 Start API + UI (default)
  ./commands dev [flags]     Same as default
  ./commands build           Build the release installer
  ./commands backend [args]  Start the local API only
  ./commands check           npm run check (typecheck + test + build)
  ./commands help            Show this help

Dev flags:
  --vite                     Force browser Vite UI (Windows default)
  --tauri                    Force native Tauri window (Unix default)

Backend examples:
  ./commands backend
  ./commands backend --check-config
  ./commands backend --migrate

npm aliases:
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
      stdio: "inherit",
      env: { ...process.env, ...options.env },
      shell: Boolean(options.shell),
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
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

function apiIsReady() {
  return new Promise((resolve) => {
    const request = http.get(HEALTH_URL, { timeout: 1000 }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        const ok =
          /"ok"\s*:\s*true/.test(body) &&
          /"clinical_readiness"\s*:\s*false/.test(body);
        resolve(ok);
      });
    });
    request.on("error", () => resolve(false));
    request.on("timeout", () => {
      request.destroy();
      resolve(false);
    });
  });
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

async function cargoCleanDev(frontend) {
  if (!appStarted || frontend !== "tauri") return;
  try {
    const code = await run(
      "cargo",
      ["clean", "--manifest-path", path.join(root, "src-tauri", "Cargo.toml")],
      { shell: isWin },
    );
    if (code !== 0) {
      console.error("Could not clean the generated Tauri build cache.");
    }
  } catch {
    console.error("Could not clean the generated Tauri build cache.");
  }
}

async function cleanup(frontend) {
  if (cleaningUp) return;
  cleaningUp = true;
  stopOwnedBackend();
  await cargoCleanDev(frontend);
}

/**
 * @param {string[]} args
 */
async function runDev(args) {
  const wantTauri = args.includes("--tauri");
  const wantVite = args.includes("--vite");
  /** @type {'vite' | 'tauri'} */
  const frontend = wantTauri
    ? "tauri"
    : wantVite
      ? "vite"
      : isWin
        ? "vite"
        : "tauri";

  process.on("SIGINT", () => {
    void cleanup(frontend).finally(() => process.exit(130));
  });
  process.on("SIGTERM", () => {
    void cleanup(frontend).finally(() => process.exit(143));
  });

  if (await apiIsReady()) {
    console.log("Reusing the local AskOrAct feedback API.");
  } else {
    console.log("Starting the local AskOrAct feedback API...");
    startBackend();
    const ready = await waitForApiReady();
    if (!ready) {
      const exitedEarly =
        backendChild !== null && backendChild.exitCode !== null;
      stopOwnedBackend();
      console.error(
        exitedEarly
          ? "The feedback API stopped before becoming ready."
          : "The feedback API did not become ready within 30 seconds.",
      );
      process.exit(1);
    }
  }

  appStarted = true;
  const cargoEnv = {
    CARGO_TARGET_DIR: path.join(root, "src-tauri", "target", "dev"),
  };

  let exitCode = 1;
  try {
    if (frontend === "tauri") {
      console.log("Starting Tauri + Vite (http://127.0.0.1:1420)...");
      if (isWin) {
        console.log(
          "If libclang/Rust prerequisites are missing, use: ./commands --vite",
        );
      }
      exitCode = await run("npm", ["run", "tauri", "--", "dev"], {
        env: cargoEnv,
        shell: isWin,
      });
    } else {
      console.log(
        "Starting Vite UI at http://127.0.0.1:1420 (backend on :8765)...",
      );
      console.log(
        "For the native Tauri window (when Rust/libclang are ready): ./commands --tauri",
      );
      exitCode = await run("npm", ["run", "dev"], { shell: isWin });
    }
  } finally {
    await cleanup(frontend);
  }
  process.exit(exitCode);
}

/**
 * @param {string[]} args
 */
function parseArgv(args) {
  if (args.length === 0) {
    return { command: "dev", forward: [] };
  }

  const head = args[0];
  if (head === "help" || head === "--help" || head === "-h") {
    return { command: "help", forward: [] };
  }
  if (head === "dev" || head === "build" || head === "backend" || head === "check") {
    return { command: head, forward: args.slice(1) };
  }
  // Flags-only (e.g. ./commands --vite) → default launch
  if (head.startsWith("-")) {
    return { command: "dev", forward: args };
  }

  return { command: "unknown", forward: args, unknown: head };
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

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  stopOwnedBackend();
  process.exit(1);
});

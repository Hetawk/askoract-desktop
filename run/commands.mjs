#!/usr/bin/env node
/**
 * Unified cross-platform desktop launcher.
 *
 * Starts (or reuses) the local AskOrAct feedback API, then starts the UI.
 * Default frontend: Vite on Windows, Tauri on macOS/Linux.
 *
 * Flags:
 *   --vite   Force browser Vite UI (http://127.0.0.1:1420)
 *   --tauri  Force native Tauri window + Vite
 *
 * Invoked by root stubs (`./commands`, `.\commands`, `npm run start`).
 */
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const wantTauri = args.includes("--tauri");
const wantVite = args.includes("--vite");
const isWin = process.platform === "win32";

/** @type {'vite' | 'tauri'} */
const frontend = wantTauri
  ? "tauri"
  : wantVite
    ? "vite"
    : isWin
      ? "vite"
      : "tauri";

const HEALTH_URL = "http://127.0.0.1:8765/health";
const READY_TIMEOUT_MS = 30_000;

/** @type {import('node:child_process').ChildProcess | null} */
let backendChild = null;
let appStarted = false;
let cleaningUp = false;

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

async function cargoCleanDev() {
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

async function cleanup() {
  if (cleaningUp) return;
  cleaningUp = true;
  stopOwnedBackend();
  await cargoCleanDev();
}

async function main() {
  process.on("SIGINT", () => {
    void cleanup().finally(() => process.exit(130));
  });
  process.on("SIGTERM", () => {
    void cleanup().finally(() => process.exit(143));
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
          "If libclang/Rust prerequisites are missing, use: .\\commands --vite",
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
      if (isWin) {
        console.log(
          "For the native Tauri window (when Rust/libclang are ready): .\\commands --tauri",
        );
      } else {
        console.log("For the native Tauri window: ./commands --tauri");
      }
      exitCode = await run("npm", ["run", "dev"], { shell: isWin });
    }
  } finally {
    await cleanup();
  }
  process.exit(exitCode);
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await cleanup();
  process.exit(1);
});

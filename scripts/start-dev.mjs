#!/usr/bin/env node
/**
 * Cross-platform entry for `npm run start` / `npm run desktop`.
 *
 * Windows: runs commands.ps1 (Vite UI by default; pass --tauri for native).
 * Unix:    runs ./commands (backend + Tauri). Pass --vite for backend + Vite.
 *
 * Examples:
 *   npm run start
 *   npm run start -- --tauri
 *   npm run start -- --vite
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const wantTauri = args.includes("--tauri");
const wantVite = args.includes("--vite");
const isWin = process.platform === "win32";

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: root,
      stdio: "inherit",
      shell: Boolean(options.shell),
      env: process.env,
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

async function main() {
  if (isWin) {
    const psArgs = [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(root, "commands.ps1"),
      "-Frontend",
      wantTauri ? "tauri" : "vite",
    ];
    process.exit(await run("powershell.exe", psArgs));
  }

  if (wantVite && !wantTauri) {
    // Backend + browser Vite without requiring a separate helper script.
    const inline = `
set -eu
cd "$1"
backend_pid=
api_is_ready() {
  response=$(curl --silent --fail --max-time 1 http://127.0.0.1:8765/health 2>/dev/null) || return 1
  printf '%s' "$response" | grep -Eq '"ok"[[:space:]]*:[[:space:]]*true' &&
    printf '%s' "$response" | grep -Eq '"clinical_readiness"[[:space:]]*:[[:space:]]*false'
}
cleanup() {
  status=$?
  trap - EXIT
  if [ -n "$backend_pid" ]; then
    kill "$backend_pid" 2>/dev/null || true
    wait "$backend_pid" 2>/dev/null || true
  fi
  exit "$status"
}
trap cleanup EXIT
if api_is_ready; then
  printf '%s\\n' "Reusing the local AskOrAct feedback API."
else
  printf '%s\\n' "Starting the local AskOrAct feedback API..."
  PYTHONDONTWRITEBYTECODE=1 sh ./commands-backend &
  backend_pid=$!
  attempts=0
  while [ "$attempts" -lt 30 ]; do
    if api_is_ready; then break; fi
    if ! kill -0 "$backend_pid" 2>/dev/null; then
      wait "$backend_pid" 2>/dev/null || true
      printf '%s\\n' "The feedback API stopped before becoming ready." >&2
      exit 1
    fi
    attempts=$((attempts + 1))
    sleep 1
  done
  if ! api_is_ready; then
    printf '%s\\n' "The feedback API did not become ready within 30 seconds." >&2
    exit 1
  fi
fi
npm run dev
`;
    process.exit(await run("bash", ["-c", inline, "start-dev", root]));
  }

  process.exit(await run(path.join(root, "commands"), []));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

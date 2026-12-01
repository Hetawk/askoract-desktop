#!/usr/bin/env node
/**
 * Cross-platform backend launcher for `npm run backend`.
 * Windows: commands-backend.ps1; Unix: ./commands-backend.
 * Extra args are forwarded (e.g. --check-config, --migrate).
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const forward = process.argv.slice(2);
const isWin = process.platform === "win32";

const child = isWin
  ? spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(root, "commands-backend.ps1"),
        ...forward,
      ],
      { cwd: root, stdio: "inherit" },
    )
  : spawn(path.join(root, "commands-backend"), forward, {
      cwd: root,
      stdio: "inherit",
    });

child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 1);
});
child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});

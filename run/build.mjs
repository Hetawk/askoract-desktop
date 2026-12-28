#!/usr/bin/env node
/**
 * Cross-platform Tauri release build + optional cleanup of generated outputs.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

import { runPreflightDoctor } from "./doctor.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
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

function listBundleFiles(dir, matches = []) {
  if (!fs.existsSync(dir)) return matches;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listBundleFiles(full, matches);
      continue;
    }
    if (/\.(dmg|msi|exe|app\.tar\.gz)$/i.test(entry.name)) {
      matches.push(full);
    }
  }
  return matches;
}

function waitForEnter(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(prompt, () => {
      rl.close();
      resolve();
    });
  });
}

async function main() {
  const doctor = await runPreflightDoctor({ rootDir: root });
  const cargoTarget = path.join(root, "src-tauri", "target");
  const code = await run("npm", ["run", "tauri", "--", "build"], {
    env: { ...doctor.envOverrides, CARGO_TARGET_DIR: cargoTarget },
    shell: process.platform === "win32",
  });
  if (code !== 0) process.exit(code);

  console.log("");
  console.log("Build output files:");
  const bundle = path.join(cargoTarget, "release", "bundle");
  for (const file of listBundleFiles(bundle)) {
    console.log(file);
  }

  console.log("");
  console.log(
    "Install the app, then close it. Press Enter to remove generated build outputs; Ctrl+C keeps them for later.",
  );
  await waitForEnter("");

  const cleanCode = await run(
    "cargo",
    ["clean", "--manifest-path", path.join(root, "src-tauri", "Cargo.toml")],
    { shell: process.platform === "win32" },
  );
  if (cleanCode !== 0) process.exit(cleanCode);

  for (const name of ["dist", "dist-review"]) {
    const dist = path.join(root, name);
    if (fs.existsSync(dist)) {
      fs.rmSync(dist, { recursive: true, force: true });
    }
  }
  console.log("Generated Tauri and frontend build outputs cleaned.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

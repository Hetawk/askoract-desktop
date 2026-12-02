/**
 * Shared Whisper ggml-tiny helpers for Vite middleware and CLI.
 * Paths mirror Tauri: AppData/com.askoract.desktop/ggml-tiny.bin
 * Staging (download): desktop/models/ggml-tiny.bin
 */
import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  renameSync,
  unlinkSync,
  statSync,
} from "node:fs";
import { readFile, mkdir, rename, copyFile, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir, platform } from "node:os";

export const MODEL_FILENAME = "ggml-tiny.bin";
export const MODEL_URL =
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
export const MODEL_SIZE = 77_691_713;
export const MODEL_SHA256 =
  "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
export const APP_IDENTIFIER = "com.askoract.desktop";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DESKTOP_ROOT = join(__dirname, "..");
export const STAGING_DIR = join(DESKTOP_ROOT, "models");
export const STAGING_PATH = join(STAGING_DIR, MODEL_FILENAME);
export const STAGING_PARTIAL = join(STAGING_DIR, `${MODEL_FILENAME}.partial`);

/** @returns {string} */
export function appDataDir() {
  const os = platform();
  if (os === "win32") {
    const base = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    return join(base, APP_IDENTIFIER);
  }
  if (os === "darwin") {
    return join(homedir(), "Library", "Application Support", APP_IDENTIFIER);
  }
  const xdg = process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
  return join(xdg, APP_IDENTIFIER);
}

export function installedPath() {
  return join(appDataDir(), MODEL_FILENAME);
}

/** @param {string} path */
export async function fileSha256(path) {
  const hash = createHash("sha256");
  const data = await readFile(path);
  hash.update(data);
  return hash.digest("hex");
}

/** @param {string} path */
export async function isVerifiedModel(path) {
  try {
    const st = statSync(path);
    if (!st.isFile() || st.size !== MODEL_SIZE) {
      return false;
    }
    const digest = await fileSha256(path);
    return digest === MODEL_SHA256;
  } catch {
    return false;
  }
}

/**
 * @typedef {"missing" | "downloaded" | "installed" | "downloading" | "installing" | "error"} WhisperModelPhase
 */

/**
 * @typedef {{
 *   phase: WhisperModelPhase,
 *   progress: number | null,
 *   installed: boolean,
 *   downloaded: boolean,
 *   installedPath: string,
 *   stagingPath: string,
 *   error?: string,
 *   runtimeNote?: string,
 * }} WhisperModelStatus
 */

let activeDownload = /** @type {{ controller: AbortController } | null} */ (null);
let lastError = /** @type {string | null} */ (null);
let lastProgress = /** @type {number | null} */ (null);

export function getRuntimeJobState() {
  if (activeDownload) {
    return {
      phase: /** @type {const} */ ("downloading"),
      progress: lastProgress,
      error: null,
    };
  }
  return {
    phase: null,
    progress: lastProgress,
    error: lastError,
  };
}

/** @returns {Promise<WhisperModelStatus>} */
export async function resolveModelStatus() {
  const installed = await isVerifiedModel(installedPath());
  const downloaded =
    installed ||
    (await isVerifiedModel(STAGING_PATH)) ||
    (await isVerifiedModel(STAGING_PARTIAL));
  const job = getRuntimeJobState();

  if (job.phase === "downloading") {
    return {
      phase: "downloading",
      progress: job.progress,
      installed,
      downloaded,
      installedPath: installedPath(),
      stagingPath: STAGING_PATH,
    };
  }

  if (lastError && !installed) {
    return {
      phase: "error",
      progress: null,
      installed,
      downloaded,
      installedPath: installedPath(),
      stagingPath: STAGING_PATH,
      error: lastError,
    };
  }

  if (installed) {
    return {
      phase: "installed",
      progress: 100,
      installed: true,
      downloaded: true,
      installedPath: installedPath(),
      stagingPath: STAGING_PATH,
    };
  }

  if (downloaded) {
    return {
      phase: "downloaded",
      progress: 100,
      installed: false,
      downloaded: true,
      installedPath: installedPath(),
      stagingPath: STAGING_PATH,
    };
  }

  return {
    phase: "missing",
    progress: null,
    installed: false,
    downloaded: false,
    installedPath: installedPath(),
    stagingPath: STAGING_PATH,
  };
}

/**
 * @param {(n: number) => void} [onProgress]
 * @param {AbortSignal} [signal]
 */
export async function downloadModelToStaging(onProgress, signal) {
  if (activeDownload) {
    throw new Error("download_already_running");
  }
  lastError = null;
  lastProgress = 0;
  if (await isVerifiedModel(STAGING_PATH)) {
    lastProgress = 100;
    onProgress?.(100);
    return STAGING_PATH;
  }
  if (await isVerifiedModel(installedPath())) {
    await mkdir(STAGING_DIR, { recursive: true });
    await copyFile(installedPath(), STAGING_PATH);
    lastProgress = 100;
    onProgress?.(100);
    return STAGING_PATH;
  }

  await mkdir(STAGING_DIR, { recursive: true });
  const controller = new AbortController();
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  activeDownload = { controller };
  try {
    onProgress?.(0);
    const response = await fetch(MODEL_URL, {
      headers: { "User-Agent": "AskOrAct Desktop" },
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error("model_download_failed");
    }

    const hash = createHash("sha256");
    let downloaded = 0;
    let lastReported = 0;
    const file = createWriteStream(STAGING_PARTIAL);

    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        downloaded += value.byteLength;
        if (downloaded > MODEL_SIZE) {
          throw new Error("model_integrity_check_failed");
        }
        hash.update(value);
        await new Promise((resolve, reject) => {
          file.write(Buffer.from(value), (err) => (err ? reject(err) : resolve(undefined)));
        });
        const progress = Math.min(
          99,
          Math.round((downloaded * 100 + MODEL_SIZE / 2) / MODEL_SIZE),
        );
        if (progress > lastReported) {
          lastReported = progress;
          lastProgress = progress;
          onProgress?.(progress);
        }
      }
    } finally {
      await new Promise((resolve) => file.end(resolve));
    }

    const digest = hash.digest("hex");
    if (downloaded !== MODEL_SIZE || digest !== MODEL_SHA256) {
      try {
        unlinkSync(STAGING_PARTIAL);
      } catch {
        /* ignore */
      }
      throw new Error("model_integrity_check_failed");
    }

    renameSync(STAGING_PARTIAL, STAGING_PATH);
    lastProgress = 100;
    onProgress?.(100);
    return STAGING_PATH;
  } catch (err) {
    lastError = err instanceof Error ? err.message : "model_download_failed";
    try {
      if (existsSync(STAGING_PARTIAL)) {
        unlinkSync(STAGING_PARTIAL);
      }
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    activeDownload = null;
  }
}

export function cancelDownload() {
  if (activeDownload?.controller) {
    activeDownload.controller.abort();
    activeDownload = null;
    lastError = "download_cancelled";
    return true;
  }
  // Clear stale job errors so the UI returns to a retryable missing state.
  if (lastError === "download_cancelled" || lastError === "download_already_running") {
    lastError = null;
  }
  return false;
}

/** Install verified staging (or already-installed) file into AppData. */
export async function installModelFromStaging() {
  lastError = null;
  if (await isVerifiedModel(installedPath())) {
    return installedPath();
  }

  let source = null;
  if (await isVerifiedModel(STAGING_PATH)) {
    source = STAGING_PATH;
  } else if (await isVerifiedModel(STAGING_PARTIAL)) {
    renameSync(STAGING_PARTIAL, STAGING_PATH);
    source = STAGING_PATH;
  }

  if (!source) {
    lastError = "model_not_downloaded";
    throw new Error("model_not_downloaded");
  }

  const destDir = appDataDir();
  await mkdir(destDir, { recursive: true });
  const dest = installedPath();
  const temp = `${dest}.partial`;
  await copyFile(source, temp);
  if (!(await isVerifiedModel(temp))) {
    try {
      await unlink(temp);
    } catch {
      /* ignore */
    }
    lastError = "model_integrity_check_failed";
    throw new Error("model_integrity_check_failed");
  }
  await rename(temp, dest);
  return dest;
}

/** CLI entry: node scripts/whisper-model.mjs [status|download|install] */
async function main() {
  const cmd = process.argv[2] || "status";
  if (cmd === "status") {
    console.log(JSON.stringify(await resolveModelStatus(), null, 2));
    return;
  }
  if (cmd === "download") {
    await downloadModelToStaging((p) => {
      process.stdout.write(`\rdownload ${p}%`);
    });
    process.stdout.write("\n");
    console.log(JSON.stringify(await resolveModelStatus(), null, 2));
    return;
  }
  if (cmd === "install") {
    const status = await resolveModelStatus();
    if (!status.downloaded) {
      await downloadModelToStaging((p) => {
        process.stdout.write(`\rdownload ${p}%`);
      });
      process.stdout.write("\n");
    }
    const path = await installModelFromStaging();
    console.log(
      JSON.stringify({ installedPath: path, ...(await resolveModelStatus()) }, null, 2),
    );
    return;
  }
  console.error("Usage: node scripts/whisper-model.mjs [status|download|install]");
  process.exitCode = 1;
}

const isDirectRun =
  process.argv[1] &&
  fileURLToPath(import.meta.url).replaceAll("\\", "/") ===
    process.argv[1].replaceAll("\\", "/");

if (isDirectRun) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}

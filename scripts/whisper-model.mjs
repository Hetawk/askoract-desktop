/**
 * Shared Whisper ggml-tiny helpers for Vite middleware and CLI.
 * Paths mirror Tauri: AppData/com.askoract.desktop/ggml-tiny.bin
 * Staging (download): desktop/models/ggml-tiny.bin
 *
 * Downloads use node:https (not fetch) so we can:
 *  - set connect and stall timeouts,
 *  - resume a partial file with HTTP Range,
 *  - retry with backoff and try a mirror list,
 *  - fall back to public DNS when the local resolver returns an unreachable
 *    (often poisoned) address for huggingface.co.
 * Every byte is verified against MODEL_SIZE + MODEL_SHA256 before it is used,
 * so a mirror can never ship an unverified binary.
 */
import { createHash } from "node:crypto";
import dns from "node:dns";
import {
  closeSync,
  createReadStream,
  createWriteStream,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { copyFile, mkdir, readFile, rename, statfs, unlink } from "node:fs/promises";
import https from "node:https";
import http from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir, platform } from "node:os";

export const MODEL_FILENAME = "ggml-tiny.bin";
export const MODEL_URL =
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin";
/**
 * Tried in order. huggingface.co is blocked or reset at the TLS layer on some
 * networks, so we fall back to ModelScope (serves the same LFS object) and the
 * hf-mirror.com redirector. The pinned size + SHA-256 below is what makes any
 * mirror safe: bytes that do not match are discarded and never installed.
 */
export const MODEL_URLS = [
  MODEL_URL,
  "https://www.modelscope.cn/models/cjc1887415157/whisper.cpp/resolve/master/ggml-tiny.bin",
  "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
];
export const MODEL_SIZE = 77_691_713;
export const MODEL_SHA256 =
  "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21";
export const APP_IDENTIFIER = "com.askoract.desktop";

const PUBLIC_DNS_SERVERS = ["1.1.1.1", "8.8.8.8"];
/** Time to first response headers per hop; slow VPN / cross-border routes need headroom. */
const CONNECT_TIMEOUT_MS = 30_000;
const STALL_TIMEOUT_MS = 30_000;
const LOCK_STALE_MS = 30 * 60 * 1000;
const RECENT_WRITE_MS = 15_000;
const MAX_REDIRECTS = 5;

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DESKTOP_ROOT = join(__dirname, "..");

/** Test hooks: swap paths / expected size+hash without touching real files. */
const overrides = {
  size: MODEL_SIZE,
  sha256: MODEL_SHA256,
  stagingDir: /** @type {string | null} */ (null),
  appDataDir: /** @type {string | null} */ (null),
  allowHttpLoopback: false,
};

/**
 * @param {{ size?: number, sha256?: string, stagingDir?: string, appDataDir?: string, allowHttpLoopback?: boolean }} next
 */
export function configureModelForTests(next) {
  Object.assign(overrides, next);
}

export function resetModelConfig() {
  overrides.size = MODEL_SIZE;
  overrides.sha256 = MODEL_SHA256;
  overrides.stagingDir = null;
  overrides.appDataDir = null;
  overrides.allowHttpLoopback = false;
  activeDownload = null;
  lastError = null;
  lastProgress = null;
}

export function stagingDir() {
  return overrides.stagingDir ?? join(DESKTOP_ROOT, "models");
}
export function stagingPath() {
  return join(stagingDir(), MODEL_FILENAME);
}
export function stagingPartialPath() {
  return join(stagingDir(), `${MODEL_FILENAME}.partial`);
}
function lockPath() {
  return join(stagingDir(), `${MODEL_FILENAME}.lock`);
}

/** @returns {string} */
export function appDataDir() {
  if (overrides.appDataDir) {
    return overrides.appDataDir;
  }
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

/* ------------------------------------------------------------------ errors */

/**
 * Safe, user-presentable failure. `code` is a stable identifier the UI maps to
 * EN / zh-CN text; `detail` is a short non-secret hint (HTTP status, host, errno).
 */
export class ModelError extends Error {
  /**
   * @param {string} code
   * @param {string} [detail]
   * @param {{ retryable?: boolean, nextUrl?: boolean, fatal?: boolean }} [flags]
   */
  constructor(code, detail, flags = {}) {
    super(detail ? `${code}:${detail}` : code);
    this.name = "ModelError";
    this.code = code;
    this.detail = detail;
    this.retryable = flags.retryable ?? true;
    this.nextUrl = flags.nextUrl ?? false;
    this.fatal = flags.fatal ?? false;
    /** True when we never got an HTTP response (DNS / TCP / TLS / connect timeout). */
    this.connectFailure = false;
  }
}

/**
 * @param {unknown} err
 * @param {string} [fallbackCode]
 * @returns {ModelError}
 */
export function toModelError(err, fallbackCode = "model_download_failed") {
  if (err instanceof ModelError) {
    return err;
  }
  const code = /** @type {{ code?: string }} */ (err)?.code;
  if (code === "ENOSPC") {
    return new ModelError("model_disk_full", undefined, { fatal: true });
  }
  if (["EBUSY", "EPERM", "EACCES", "EROFS", "ENOENT", "EMFILE", "ENOTDIR"].includes(String(code))) {
    return new ModelError("model_file_unavailable", String(code), { fatal: true });
  }
  if (err instanceof Error && err.name === "AbortError") {
    return new ModelError("download_cancelled", undefined, { fatal: true });
  }
  return new ModelError(fallbackCode, code ? String(code) : undefined);
}

/** Parse "code" or "code:detail" strings (Tauri command errors, ModelError.message). */
export function parseModelErrorString(raw) {
  const text = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  const index = text.indexOf(":");
  return index === -1
    ? { code: text, detail: undefined }
    : { code: text.slice(0, index), detail: text.slice(index + 1) };
}

const EN_MESSAGES = {
  model_download_timeout: "the connection timed out",
  model_download_network: "the download server could not be reached",
  model_download_tls: "a secure connection could not be verified",
  model_download_http: "the download server returned an error",
  model_integrity_check_failed: "the downloaded file failed the checksum check",
  model_disk_full: "there is not enough free disk space",
  model_file_unavailable: "the model file could not be written (in use or no permission)",
  model_download_busy: "another download is already writing this file",
  model_not_downloaded: "the model has not been downloaded yet",
  model_install_failed: "the model could not be copied into the app data folder",
  download_cancelled: "the download was cancelled",
  model_download_failed: "the download failed",
};

/** English text for the CLI. The UI uses the i18n catalogs instead. */
export function describeModelErrorEn(code, detail) {
  const base = EN_MESSAGES[code] ?? EN_MESSAGES.model_download_failed;
  return detail ? `${base} (${detail})` : base;
}

/* ------------------------------------------------------------- verification */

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
    if (!st.isFile() || st.size !== overrides.size) {
      return false;
    }
    const digest = await fileSha256(path);
    return digest === overrides.sha256;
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
 *   errorDetail?: string,
 *   runtimeNote?: string,
 * }} WhisperModelStatus
 */

let activeDownload = /** @type {{ controller: AbortController } | null} */ (null);
let lastError = /** @type {ModelError | null} */ (null);
let lastProgress = /** @type {number | null} */ (null);

/** @param {ModelError | null} error */
function setLastError(error) {
  lastError = error;
}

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
    error: lastError?.code ?? null,
  };
}

/** @returns {Promise<WhisperModelStatus>} */
export async function resolveModelStatus() {
  const installed = await isVerifiedModel(installedPath());
  const downloaded =
    installed ||
    (await isVerifiedModel(stagingPath())) ||
    (await isVerifiedModel(stagingPartialPath()));
  const common = {
    installedPath: installedPath(),
    stagingPath: stagingPath(),
  };

  if (activeDownload) {
    return {
      phase: "downloading",
      progress: lastProgress,
      installed,
      downloaded,
      ...common,
    };
  }

  if (lastError && !installed && lastError.code !== "download_cancelled") {
    return {
      phase: "error",
      progress: null,
      installed,
      downloaded,
      ...common,
      error: lastError.code,
      ...(lastError.detail ? { errorDetail: lastError.detail } : {}),
    };
  }

  if (installed) {
    return { phase: "installed", progress: 100, installed: true, downloaded: true, ...common };
  }

  if (downloaded) {
    return { phase: "downloaded", progress: 100, installed: false, downloaded: true, ...common };
  }

  return { phase: "missing", progress: null, installed: false, downloaded: false, ...common };
}

/* ------------------------------------------------------------------ network */

/** Resolve through public DNS when the system resolver gives an unreachable answer. */
function makePublicLookup() {
  const resolver = new dns.Resolver({ timeout: 4000, tries: 1 });
  resolver.setServers(PUBLIC_DNS_SERVERS);
  return (hostname, options, callback) => {
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    resolver.resolve4(hostname, (err, addresses) => {
      if (err) {
        callback(err);
        return;
      }
      if (options?.all) {
        callback(null, addresses.map((address) => ({ address, family: 4 })));
      } else {
        callback(null, addresses[0], 4);
      }
    });
  };
}

/** @param {unknown} err @param {string} host */
function classifyNetworkError(err, host) {
  if (err instanceof ModelError) {
    return err;
  }
  const code = String(/** @type {{ code?: string }} */ (err)?.code ?? "");
  if (code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return new ModelError("model_download_timeout", host);
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ESERVFAIL") {
    return new ModelError("model_download_network", `${host} DNS`);
  }
  if (
    code.startsWith("CERT_") ||
    code.startsWith("ERR_TLS") ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "ERR_SSL_WRONG_VERSION_NUMBER"
  ) {
    return new ModelError("model_download_tls", host);
  }
  return new ModelError("model_download_network", code ? `${host} ${code}` : host);
}

/**
 * GET with manual redirect handling. Resolves with the final response (any status).
 * @param {string} url
 * @param {{ headers?: Record<string, string>, signal?: AbortSignal, dnsMode: "system" | "public", depth?: number }} opts
 * @returns {Promise<import("node:http").IncomingMessage>}
 */
function openStream(url, opts) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const host = target.hostname;
    const isLoopback = host === "127.0.0.1" || host === "localhost";
    if (target.protocol !== "https:" && !(overrides.allowHttpLoopback && isLoopback)) {
      reject(new ModelError("model_download_tls", host, { retryable: false, nextUrl: true }));
      return;
    }
    const transport = target.protocol === "https:" ? https : http;
    if (opts.signal?.aborted) {
      reject(new ModelError("download_cancelled", undefined, { fatal: true }));
      return;
    }

    const request = transport.request(
      target,
      {
        method: "GET",
        headers: { "User-Agent": "AskOrAct Desktop", Accept: "*/*", ...(opts.headers ?? {}) },
        ...(opts.dnsMode === "public" && !isLoopback ? { lookup: makePublicLookup() } : {}),
      },
      (response) => {
        clearTimeout(connectTimer);
        const status = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
          response.resume();
          const depth = (opts.depth ?? 0) + 1;
          if (depth > MAX_REDIRECTS) {
            reject(new ModelError("model_download_http", "redirects", { nextUrl: true }));
            return;
          }
          let next;
          try {
            next = new URL(response.headers.location, target).toString();
          } catch {
            reject(new ModelError("model_download_http", "redirect", { nextUrl: true }));
            return;
          }
          openStream(next, { ...opts, depth }).then(resolve, reject);
          return;
        }
        resolve(response);
      },
    );

    const connectTimer = setTimeout(() => {
      request.destroy(new ModelError("model_download_timeout", host));
    }, CONNECT_TIMEOUT_MS);

    const onAbort = () => {
      request.destroy(new ModelError("download_cancelled", undefined, { fatal: true }));
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    request.on("error", (err) => {
      clearTimeout(connectTimer);
      opts.signal?.removeEventListener("abort", onAbort);
      const failure = classifyNetworkError(err, host);
      failure.connectFailure = true;
      reject(failure);
    });
    request.end();
  });
}

/** @param {number} status @param {string} host */
function httpStatusError(status, host) {
  const transient = status >= 500 || status === 408 || status === 429;
  return new ModelError("model_download_http", `${status} ${host}`, {
    retryable: transient,
    nextUrl: !transient,
  });
}

/** @param {number} ms @param {AbortSignal} signal */
function sleep(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
      { once: true },
    );
  });
}

/** @param {string} path */
function safeSize(path) {
  try {
    const st = statSync(path);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

/** @param {string} path */
function safeUnlink(path) {
  try {
    unlinkSync(path);
  } catch {
    /* ignore */
  }
}

/** @param {import("node:crypto").Hash} hash @param {string} path */
function hashFileInto(hash, path) {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
}

/** @param {import("node:fs").WriteStream} file */
function endFile(file) {
  return new Promise((resolve) => {
    if (file.destroyed || file.writableFinished) {
      resolve(undefined);
      return;
    }
    file.once("close", () => resolve(undefined));
    file.end();
  });
}

/** One HTTP attempt for one URL; resumes the partial file when the server allows it. */
async function downloadAttempt(url, dnsMode, controller, onProgress) {
  const partial = stagingPartialPath();
  const host = new URL(url).hostname;
  let existing = safeSize(partial);
  if (existing >= overrides.size) {
    safeUnlink(partial);
    existing = 0;
  }

  const response = await openStream(url, {
    signal: controller.signal,
    dnsMode,
    headers: existing > 0 ? { Range: `bytes=${existing}-` } : {},
  });

  const status = response.statusCode ?? 0;
  if (status === 416) {
    response.resume();
    safeUnlink(partial);
    throw new ModelError("model_download_http", `416 ${host}`);
  }
  if (status === 200) {
    const length = Number(response.headers["content-length"] ?? NaN);
    if (Number.isFinite(length) && length !== overrides.size) {
      response.resume();
      throw new ModelError("model_integrity_check_failed", `size ${length}`, {
        retryable: false,
        nextUrl: true,
      });
    }
    existing = 0;
  } else if (status === 206) {
    const start = Number(/bytes (\d+)-/.exec(String(response.headers["content-range"] ?? ""))?.[1]);
    if (start !== existing) {
      response.resume();
      safeUnlink(partial);
      throw new ModelError("model_download_failed", "resume");
    }
  } else {
    response.resume();
    throw httpStatusError(status, host);
  }

  const hash = createHash("sha256");
  if (existing > 0) {
    await hashFileInto(hash, partial);
  }
  let downloaded = existing;
  let lastReported = -1;
  const report = () => {
    const progress = Math.min(99, Math.round((downloaded * 100 + overrides.size / 2) / overrides.size));
    if (progress > lastReported) {
      lastReported = progress;
      lastProgress = progress;
      onProgress?.(progress);
    }
  };
  report();

  response.setTimeout(STALL_TIMEOUT_MS, () => {
    response.destroy(new ModelError("model_download_timeout", host));
  });
  const onAbort = () => response.destroy(new ModelError("download_cancelled", undefined, { fatal: true }));
  controller.signal.addEventListener("abort", onAbort, { once: true });

  const file = createWriteStream(partial, { flags: existing > 0 ? "a" : "w" });
  const fileFailed = new Promise((_, reject) => file.once("error", reject));
  fileFailed.catch(() => {});
  try {
    try {
      for await (const chunk of response) {
        downloaded += chunk.length;
        if (downloaded > overrides.size) {
          throw new ModelError("model_integrity_check_failed", "size", { retryable: false, nextUrl: true });
        }
        hash.update(chunk);
        const flushed = new Promise((resolve, reject) => {
          file.write(chunk, (err) => (err ? reject(err) : resolve(undefined)));
        });
        await Promise.race([flushed, fileFailed]);
        report();
      }
    } catch (err) {
      throw err instanceof ModelError ? err : toModelError(err, "model_download_network");
    }
  } catch (err) {
    await endFile(file);
    const error = classifyStreamError(err, host);
    if (error.code === "model_integrity_check_failed") {
      safeUnlink(partial);
    }
    throw error;
  } finally {
    controller.signal.removeEventListener("abort", onAbort);
  }
  await endFile(file);

  const digest = hash.digest("hex");
  if (downloaded !== overrides.size || digest !== overrides.sha256) {
    safeUnlink(partial);
    throw new ModelError(
      "model_integrity_check_failed",
      downloaded !== overrides.size ? `size ${downloaded}` : "sha256",
      { retryable: false, nextUrl: true },
    );
  }
}

/** @param {unknown} err @param {string} host */
function classifyStreamError(err, host) {
  if (err instanceof ModelError) {
    return err;
  }
  const code = /** @type {{ code?: string }} */ (err)?.code;
  if (code === "ENOSPC" || code === "EBUSY" || code === "EPERM" || code === "EACCES") {
    return toModelError(err);
  }
  return classifyNetworkError(err, host);
}

/** Windows antivirus / indexers can briefly lock a new file; retry the rename. */
async function renameWithRetry(from, to) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      lastErr = err;
      const code = /** @type {{ code?: string }} */ (err)?.code;
      if (code !== "EBUSY" && code !== "EPERM" && code !== "EACCES") {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
    }
  }
  throw toModelError(lastErr, "model_file_unavailable");
}

/** Cross-process guard so the CLI and the Vite middleware never write one partial together. */
function acquireLock() {
  const path = lockPath();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(path, "wx");
      writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
      closeSync(fd);
      return () => safeUnlink(path);
    } catch (err) {
      if (/** @type {{ code?: string }} */ (err)?.code !== "EEXIST") {
        throw toModelError(err, "model_file_unavailable");
      }
      let holder = { pid: 0, at: 0 };
      try {
        holder = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        /* unreadable lock is treated as stale */
      }
      const alive = isProcessAlive(holder.pid);
      if (holder.pid !== process.pid && alive && Date.now() - holder.at < LOCK_STALE_MS) {
        throw new ModelError("model_download_busy", undefined, { fatal: true });
      }
      safeUnlink(path);
    }
  }
  throw new ModelError("model_download_busy", undefined, { fatal: true });
}

/** @param {number} pid */
function isProcessAlive(pid) {
  if (!pid) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return /** @type {{ code?: string }} */ (err)?.code === "EPERM";
  }
}

/**
 * @param {(n: number) => void} [onProgress]
 * @param {AbortSignal} [signal]
 * @param {{ urls?: string[], attemptsPerUrl?: number, backoffMs?: number }} [options]
 */
export async function downloadModelToStaging(onProgress, signal, options = {}) {
  if (activeDownload) {
    throw new Error("download_already_running");
  }
  setLastError(null);
  lastProgress = 0;
  if (await isVerifiedModel(stagingPath())) {
    lastProgress = 100;
    onProgress?.(100);
    return stagingPath();
  }
  if (await isVerifiedModel(installedPath())) {
    await mkdir(stagingDir(), { recursive: true });
    await copyFile(installedPath(), stagingPath());
    lastProgress = 100;
    onProgress?.(100);
    return stagingPath();
  }

  const controller = new AbortController();
  if (signal) {
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  activeDownload = { controller };
  let releaseLock = () => {};
  try {
    await mkdir(stagingDir(), { recursive: true });
    releaseLock = acquireLock();

    // A finished-but-unrenamed partial (e.g. crash between verify and rename).
    if (await isVerifiedModel(stagingPartialPath())) {
      await renameWithRetry(stagingPartialPath(), stagingPath());
      lastProgress = 100;
      onProgress?.(100);
      return stagingPath();
    }

    await assertFreeSpace(overrides.size - safeSize(stagingPartialPath()));

    const urls = options.urls ?? MODEL_URLS;
    const attemptsPerUrl = options.attemptsPerUrl ?? 3;
    const backoffMs = options.backoffMs ?? 1000;
    onProgress?.(0);

    /** @type {ModelError | null} */
    let failure = null;
    for (const url of urls) {
      for (let attempt = 1; attempt <= attemptsPerUrl; attempt++) {
        if (controller.signal.aborted) {
          throw new ModelError("download_cancelled", undefined, { fatal: true });
        }
        // First attempt uses the system resolver; later ones fall back to public DNS.
        const dnsMode = attempt === 1 ? "system" : "public";
        debugLog(`attempt ${attempt}/${attemptsPerUrl} ${new URL(url).hostname} dns=${dnsMode}`);
        try {
          await downloadAttempt(url, dnsMode, controller, onProgress);
          await renameWithRetry(stagingPartialPath(), stagingPath());
          lastProgress = 100;
          onProgress?.(100);
          return stagingPath();
        } catch (err) {
          const error = classifyStreamError(err, new URL(url).hostname);
          debugLog(`  failed ${error.message}`);
          // Prefer reporting a server/checksum answer over a plain connect failure.
          if (!failure || !error.connectFailure || failure.connectFailure) {
            failure = error;
          }
          if (error.fatal || controller.signal.aborted) {
            throw error;
          }
          if (error.nextUrl || !error.retryable) {
            break;
          }
          // Attempt 2 already used public DNS; a host we cannot even connect to
          // after that is blocked or down, so move on to the next mirror.
          if (error.connectFailure && attempt >= 2) {
            break;
          }
          if (attempt < attemptsPerUrl) {
            await sleep(backoffMs * 2 ** (attempt - 1), controller.signal);
          }
        }
      }
    }
    throw failure ?? new ModelError("model_download_failed");
  } catch (err) {
    const error = controller.signal.aborted
      ? new ModelError("download_cancelled", undefined, { fatal: true })
      : toModelError(err);
    setLastError(error);
    throw error;
  } finally {
    releaseLock();
    activeDownload = null;
  }
}

/** Set ASKORACT_MODEL_DEBUG=1 to trace hosts / attempts (never logs paths or headers). */
function debugLog(message) {
  if (process.env.ASKORACT_MODEL_DEBUG) {
    console.error(`[whisper-model] ${message}`);
  }
}

/** @param {number} needed */
async function assertFreeSpace(needed) {
  try {
    const stats = await statfs(stagingDir());
    const free = Number(stats.bavail) * Number(stats.bsize);
    if (Number.isFinite(free) && free < needed + 16 * 1024 * 1024) {
      throw new ModelError("model_disk_full", undefined, { fatal: true });
    }
  } catch (err) {
    if (err instanceof ModelError) {
      throw err;
    }
    /* statfs unsupported: let the write surface ENOSPC instead */
  }
}

export function cancelDownload() {
  if (activeDownload?.controller) {
    activeDownload.controller.abort();
    activeDownload = null;
    setLastError(new ModelError("download_cancelled", undefined, { fatal: true }));
    return true;
  }
  // Clear stale job errors so the UI returns to a retryable missing state.
  if (lastError?.code === "download_cancelled" || lastError?.code === "download_already_running") {
    setLastError(null);
  }
  return false;
}

/** Install verified staging (or already-installed) file into AppData. */
export async function installModelFromStaging() {
  if (await isVerifiedModel(installedPath())) {
    setLastError(null);
    return installedPath();
  }
  try {
    let source = null;
    if (await isVerifiedModel(stagingPath())) {
      source = stagingPath();
    } else if (await isVerifiedModel(stagingPartialPath())) {
      await renameWithRetry(stagingPartialPath(), stagingPath());
      source = stagingPath();
    }

    if (!source) {
      // Keep the real reason from a failed download instead of hiding it.
      if (lastError) {
        throw lastError;
      }
      throw new ModelError("model_not_downloaded", undefined, { retryable: false });
    }

    const destDir = appDataDir();
    await mkdir(destDir, { recursive: true });
    const dest = installedPath();
    const temp = `${dest}.partial`;
    await copyFile(source, temp);
    if (!(await isVerifiedModel(temp))) {
      await unlink(temp).catch(() => {});
      throw new ModelError("model_integrity_check_failed", "install copy");
    }
    await rename(temp, dest).catch((err) => {
      throw toModelError(err, "model_install_failed");
    });
    setLastError(null);
    return dest;
  } catch (err) {
    const error = err instanceof ModelError ? err : toModelError(err, "model_install_failed");
    setLastError(error);
    throw error;
  }
}

/** CLI entry: node scripts/whisper-model.mjs [status|download|install] */
async function main() {
  const cmd = process.argv[2] || "status";
  const progress = (p) => {
    process.stdout.write(`\rdownload ${p}%`);
  };
  if (cmd === "status") {
    console.log(JSON.stringify(await resolveModelStatus(), null, 2));
    return;
  }
  if (cmd === "download") {
    await downloadModelToStaging(progress);
    process.stdout.write("\n");
    console.log(JSON.stringify(await resolveModelStatus(), null, 2));
    return;
  }
  if (cmd === "install") {
    const status = await resolveModelStatus();
    if (!status.downloaded) {
      await downloadModelToStaging(progress);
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
    const error = toModelError(err);
    console.error(`${error.code}${error.detail ? `: ${error.detail}` : ""} — ${describeModelErrorEn(error.code, error.detail)}`);
    process.exitCode = 1;
  });
}

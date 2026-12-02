import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ModelError,
  configureModelForTests,
  downloadModelToStaging,
  installModelFromStaging,
  installedPath,
  parseModelErrorString,
  resetModelConfig,
  resolveModelStatus,
  stagingPartialPath,
  stagingPath,
  toModelError,
} from "./whisper-model.mjs";

const payload = randomBytes(256 * 1024);
const sha256 = createHash("sha256").update(payload).digest("hex");

/** @type {import("node:http").Server} */
let server;
let base = "";
/** @type {Record<string, (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void>} */
let routes = {};
/** @type {Array<{ path: string, range?: string }>} */
let hits = [];
let root = "";

function serveFile(req, res) {
  const range = /bytes=(\d+)-/.exec(req.headers.range ?? "");
  if (range) {
    const start = Number(range[1]);
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${payload.length - 1}/${payload.length}`,
      "Content-Length": payload.length - start,
    });
    res.end(payload.subarray(start));
    return;
  }
  res.writeHead(200, { "Content-Length": payload.length });
  res.end(payload);
}

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.push({ path: req.url ?? "", range: req.headers.range });
    const handler = routes[req.url ?? ""];
    if (handler) {
      handler(req, res);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  hits = [];
  routes = {};
  root = mkdtempSync(join(tmpdir(), "askoract-model-"));
  configureModelForTests({
    size: payload.length,
    sha256,
    stagingDir: join(root, "models"),
    appDataDir: join(root, "appdata"),
    allowHttpLoopback: true,
  });
});

afterEach(() => {
  resetModelConfig();
  rmSync(root, { recursive: true, force: true });
});

const fast = { backoffMs: 1 };

describe("whisper model download", () => {
  it("downloads, verifies the checksum, and installs into the app data path", async () => {
    routes["/m.bin"] = serveFile;
    const progress = [];
    await downloadModelToStaging((p) => progress.push(p), undefined, {
      ...fast,
      urls: [`${base}/m.bin`],
    });
    expect(progress.at(-1)).toBe(100);
    expect(readFileSync(stagingPath()).equals(payload)).toBe(true);
    expect(existsSync(stagingPartialPath())).toBe(false);
    expect(existsSync(join(root, "models", "ggml-tiny.bin.lock"))).toBe(false);

    expect((await resolveModelStatus()).phase).toBe("downloaded");
    await installModelFromStaging();
    expect(readFileSync(installedPath()).equals(payload)).toBe(true);
    expect(await resolveModelStatus()).toMatchObject({ phase: "installed", installed: true });
  });

  it("retries a transient 503 with backoff, then succeeds", async () => {
    let calls = 0;
    routes["/m.bin"] = (req, res) => {
      calls += 1;
      if (calls < 3) {
        res.writeHead(503).end();
        return;
      }
      serveFile(req, res);
    };
    await downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] });
    expect(calls).toBe(3);
    expect(await resolveModelStatus()).toMatchObject({ phase: "downloaded" });
  });

  it("falls back to the next mirror after a 404 without retrying the dead one", async () => {
    routes["/m.bin"] = serveFile;
    await downloadModelToStaging(undefined, undefined, {
      ...fast,
      urls: [`${base}/missing.bin`, `${base}/m.bin`],
    });
    expect(hits.filter((h) => h.path === "/missing.bin")).toHaveLength(1);
    expect(readFileSync(stagingPath()).equals(payload)).toBe(true);
  });

  it("resumes a partial file with an HTTP Range request", async () => {
    routes["/m.bin"] = serveFile;
    const half = payload.length >> 1;
    await import("node:fs/promises").then((fs) => fs.mkdir(join(root, "models"), { recursive: true }));
    writeFileSync(stagingPartialPath(), payload.subarray(0, half));
    await downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] });
    expect(hits[0].range).toBe(`bytes=${half}-`);
    expect(readFileSync(stagingPath()).equals(payload)).toBe(true);
  });

  it("restarts cleanly when a server ignores Range and sends the whole file", async () => {
    routes["/m.bin"] = (_req, res) => {
      res.writeHead(200, { "Content-Length": payload.length });
      res.end(payload);
    };
    await import("node:fs/promises").then((fs) => fs.mkdir(join(root, "models"), { recursive: true }));
    writeFileSync(stagingPartialPath(), payload.subarray(0, 1000));
    await downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] });
    expect(readFileSync(stagingPath()).equals(payload)).toBe(true);
  });

  it("never ships an unverified binary: a checksum mismatch is rejected and cleaned up", async () => {
    const tampered = Buffer.from(payload);
    tampered[10] ^= 0xff;
    routes["/bad.bin"] = (_req, res) => {
      res.writeHead(200, { "Content-Length": tampered.length });
      res.end(tampered);
    };
    await expect(
      downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/bad.bin`] }),
    ).rejects.toMatchObject({ code: "model_integrity_check_failed" });
    expect(existsSync(stagingPath())).toBe(false);
    expect(existsSync(stagingPartialPath())).toBe(false);
    expect(await resolveModelStatus()).toMatchObject({
      phase: "error",
      error: "model_integrity_check_failed",
    });
  });

  it("reports the real HTTP status and keeps it through install", async () => {
    routes["/m.bin"] = (_req, res) => {
      res.writeHead(403).end();
    };
    await expect(
      downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] }),
    ).rejects.toMatchObject({ code: "model_download_http", detail: "403 127.0.0.1" });

    const status = await resolveModelStatus();
    expect(status).toMatchObject({
      phase: "error",
      error: "model_download_http",
      errorDetail: "403 127.0.0.1",
    });
    // Install must not replace the cause with a generic "not downloaded".
    await expect(installModelFromStaging()).rejects.toMatchObject({ code: "model_download_http" });
  });

  it("reports an unreachable host as a network error with the host name only", async () => {
    await expect(
      downloadModelToStaging(undefined, undefined, {
        ...fast,
        attemptsPerUrl: 1,
        urls: ["http://127.0.0.1:1/m.bin"],
      }),
    ).rejects.toMatchObject({ code: "model_download_network" });
    const status = await resolveModelStatus();
    expect(status.errorDetail).toMatch(/^127\.0\.0\.1/);
    expect(`${status.error} ${status.errorDetail}`).not.toMatch(/[\\/]/);
  });

  it("refuses a download already being written by another live process", async () => {
    routes["/m.bin"] = serveFile;
    await import("node:fs/promises").then((fs) => fs.mkdir(join(root, "models"), { recursive: true }));
    // Parent process (vitest runner) is alive and is not this pid when forked; use ppid.
    writeFileSync(
      join(root, "models", "ggml-tiny.bin.lock"),
      JSON.stringify({ pid: process.ppid, at: Date.now() }),
    );
    await expect(
      downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] }),
    ).rejects.toMatchObject({ code: "model_download_busy" });
  });

  it("clears a stale lock left by a dead process", async () => {
    routes["/m.bin"] = serveFile;
    await import("node:fs/promises").then((fs) => fs.mkdir(join(root, "models"), { recursive: true }));
    writeFileSync(
      join(root, "models", "ggml-tiny.bin.lock"),
      JSON.stringify({ pid: 2_147_483_000, at: Date.now() }),
    );
    await downloadModelToStaging(undefined, undefined, { ...fast, urls: [`${base}/m.bin`] });
    expect(readFileSync(stagingPath()).equals(payload)).toBe(true);
  });
});

describe("model error helpers", () => {
  it("maps filesystem failures to safe codes", () => {
    expect(toModelError({ code: "ENOSPC" }).code).toBe("model_disk_full");
    expect(toModelError({ code: "EBUSY" })).toMatchObject({
      code: "model_file_unavailable",
      detail: "EBUSY",
    });
  });

  it("parses code:detail strings", () => {
    expect(parseModelErrorString("model_download_http:503 huggingface.co")).toEqual({
      code: "model_download_http",
      detail: "503 huggingface.co",
    });
    expect(parseModelErrorString(new ModelError("model_disk_full"))).toEqual({
      code: "model_disk_full",
      detail: undefined,
    });
  });
});

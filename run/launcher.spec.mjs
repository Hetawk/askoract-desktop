// @vitest-environment node

import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ensureNodeModules, ensurePythonApi, nodeModulesMissing } from "./bootstrap.mjs";
import fs from "node:fs";
import os from "node:os";
import {
  buildFingerprint,
  buildMacApp,
  macAppBuildSteps,
  macAppIsCurrent,
  macAppPath,
  useMacAppBundle,
} from "./macApp.mjs";
import { formatSparkReport, reachableModels, waitForSpark } from "./spark.mjs";

const rootDir = path.join("/tmp", "desktop");
const status = (reach8b, reach32b = false, external = false) => ({
  external_model_enabled: external,
  models: [
    { id: "qwen3-8b", name: "Qwen3-8B", configured: true, reachable: reach8b },
    { id: "qwen3-32b", configured: true, reachable: reach32b },
  ],
});

describe("launcher bootstrap", () => {
  it("detects missing local Tauri/Vite commands per platform", () => {
    expect(nodeModulesMissing({ rootDir, existsSync: () => false })).toBe(true);
    expect(nodeModulesMissing({ rootDir, existsSync: () => true })).toBe(false);
    const seen = [];
    nodeModulesMissing({
      rootDir,
      platform: "win32",
      existsSync: (file) => (seen.push(file), true),
    });
    expect(seen.every((file) => file.endsWith(".cmd"))).toBe(true);
  });

  it("runs npm ci only when dependencies are missing, and says so", async () => {
    const exec = vi.fn().mockResolvedValue(0);
    const log = vi.fn();
    expect(
      await ensureNodeModules({ rootDir, existsSync: () => true, exec, log }),
    ).toEqual({ ok: true, installed: false });
    expect(exec).not.toHaveBeenCalled();

    expect(
      await ensureNodeModules({ rootDir, existsSync: () => false, exec, log }),
    ).toEqual({ ok: true, installed: true });
    expect(exec).toHaveBeenCalledWith("npm", ["ci"], expect.objectContaining({ cwd: rootDir }));
    expect(log.mock.calls[0][0]).toContain("npm ci");
  });

  it("stops when npm ci fails", async () => {
    const result = await ensureNodeModules({
      rootDir,
      existsSync: () => false,
      exec: async () => 1,
      log: () => {},
    });
    expect(result.ok).toBe(false);
  });

  it("creates the API venv only when Python is present but the API is not", async () => {
    const exec = vi.fn().mockResolvedValue(0);
    const pass = { checks: [{ id: "python", status: "PASS" }] };
    expect(await ensurePythonApi(pass, { rootDir, exec, log: () => {} })).toEqual({
      ok: true,
      installed: false,
    });
    expect(exec).not.toHaveBeenCalled();

    const missing = { checks: [{ id: "python", status: "MISSING", fix: "install python" }] };
    const plan = () => [
      {
        id: "python-venv",
        display: "python3 -m venv ../.venv && pip install",
        command: "python3",
        args: ["-m", "venv", "x"],
        postStep: { command: "x/bin/python", args: ["-m", "pip", "install"] },
      },
    ];
    const log = vi.fn();
    expect(await ensurePythonApi(missing, { rootDir, exec, log, plan })).toEqual({
      ok: true,
      installed: true,
    });
    expect(exec.mock.calls.map((call) => call[0])).toEqual(["python3", "x/bin/python"]);
    expect(log.mock.calls.flat().join(" ")).toContain("venv");

    const noPython = await ensurePythonApi(missing, {
      rootDir,
      exec,
      log: () => {},
      plan: () => [],
    });
    expect(noPython.ok).toBe(false);
  });
});

describe("launcher Spark report", () => {
  it("lists only models that are configured and reachable", () => {
    expect(reachableModels(status(true))).toEqual(["qwen3-8b"]);
    expect(reachableModels(null)).toEqual([]);
    expect(reachableModels({ models: [{ id: "x", configured: false, reachable: true }] })).toEqual([]);
  });

  it("always says it does not start or stop Spark services", () => {
    for (const payload of [status(true), status(false), null]) {
      expect(formatSparkReport(payload)[0]).toContain("does not start or stop");
    }
  });

  it("reports a clear error with next steps when the Spark is down", () => {
    const text = formatSparkReport(status(false)).join("\n");
    expect(text).toContain("NOT REACHABLE");
    expect(text).toContain("serve-chat-model.sh start qwen3-8b");
    expect(formatSparkReport(status(true)).join("\n")).toContain("Qwen3-8B is answering");
  });

  it("warns when the external paid endpoint is enabled", () => {
    expect(formatSparkReport(status(true, false, true)).join("\n")).toContain("ENABLED");
    expect(formatSparkReport(status(true)).join("\n")).not.toContain("ENABLED");
  });

  it("retries until a model answers, without waiting after the last try", async () => {
    const fetchStatus = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(status(true));
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect(reachableModels(await waitForSpark({ fetchStatus, sleep }))).toEqual(["qwen3-8b"]);
    expect(sleep).toHaveBeenCalledTimes(1);

    const down = vi.fn().mockResolvedValue(status(false));
    await waitForSpark({ fetchStatus: down, attempts: 3, sleep });
    expect(down).toHaveBeenCalledTimes(3);
  });
});

describe("macOS app bundle launch", () => {
  const target = path.join("/tmp", "desktop", "src-tauri", "target", "dev");

  it("uses the bundle only on macOS native launches without --hot", () => {
    const base = { args: [], frontend: "tauri" };
    expect(useMacAppBundle({ ...base, platform: "darwin" })).toBe(true);
    expect(useMacAppBundle({ ...base, platform: "darwin", args: ["--hot"] })).toBe(false);
    expect(useMacAppBundle({ ...base, platform: "win32" })).toBe(false);
    expect(useMacAppBundle({ ...base, platform: "linux" })).toBe(false);
    expect(useMacAppBundle({ platform: "darwin", args: [], frontend: "vite" })).toBe(false);
  });

  it("builds a debug bundle without updater artifacts, then signs it locally", () => {
    const [build, sign] = macAppBuildSteps(target);
    expect(build.args).toContain("--debug");
    expect(build.args.join(" ")).toContain('"createUpdaterArtifacts":false');
    expect(sign.command).toBe("codesign");
    expect(sign.args).toEqual(["--force", "--deep", "--sign", "-", macAppPath(target)]);
    expect(macAppPath(target).endsWith("AskOrAct Desktop.app")).toBe(true);
  });

  it("stops at the first failing step and reports no bundle", async () => {
    const run = vi.fn().mockResolvedValueOnce(1);
    expect(
      await buildMacApp({ rootDir, cargoTargetDir: target, run, log: () => {}, isCurrent: () => false }),
    ).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
    const ok = vi.fn().mockResolvedValue(0);
    expect(
      await buildMacApp({
        rootDir,
        cargoTargetDir: target,
        run: ok,
        log: () => {},
        isCurrent: () => false,
        writeStamp: () => {},
      }),
    ).toBe(macAppPath(target));
  });

  it("skips the build when the bundle matches the sources, unless forced", async () => {
    const run = vi.fn().mockResolvedValue(0);
    const log = vi.fn();
    const base = { rootDir, cargoTargetDir: target, run, log, writeStamp: () => {} };
    expect(await buildMacApp({ ...base, isCurrent: () => true })).toBe(macAppPath(target));
    expect(run).not.toHaveBeenCalled();
    expect(log.mock.calls[0][0]).toContain("up to date");
    await buildMacApp({ ...base, isCurrent: () => true, force: true });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("fingerprints sources by count and newest change", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "askoract-fp-"));
    try {
      fs.mkdirSync(path.join(dir, "src"));
      fs.writeFileSync(path.join(dir, "src", "a.ts"), "1");
      const first = buildFingerprint(dir);
      expect(first.startsWith("1:")).toBe(true);
      fs.writeFileSync(path.join(dir, "src", "b.ts"), "2");
      expect(buildFingerprint(dir)).not.toBe(first);
      expect(macAppIsCurrent(dir, path.join(dir, "target"))).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

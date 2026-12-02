// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import {
  buildSetupPlan,
  checkWebView,
  findCmake,
  findLibclang,
  formatDoctorReport,
  runDoctorSetup,
  runPreflightDoctor,
} from "./doctor.mjs";

describe("run/doctor preflight helpers", () => {
  it("finds libclang on Windows via LIBCLANG_PATH or standard LLVM directories", () => {
    const fromEnv = findLibclang({
      platform: "win32",
      env: { LIBCLANG_PATH: "D:\\CustomLLVM\\bin", PATH: "" },
      existsSync: (p) => p === "D:\\CustomLLVM\\bin\\libclang.dll",
    });
    expect(fromEnv).toMatchObject({
      found: true,
      dir: "D:\\CustomLLVM\\bin",
      file: "D:\\CustomLLVM\\bin\\libclang.dll",
      fromEnv: true,
      staleEnv: false,
    });

    const autoDetected = findLibclang({
      platform: "win32",
      env: { PATH: "", LOCALAPPDATA: "C:\\Users\\Demo\\AppData\\Local", USERPROFILE: "C:\\Users\\Demo" },
      existsSync: (p) => p === "C:\\Program Files\\LLVM\\bin\\libclang.dll",
    });
    expect(autoDetected).toMatchObject({
      found: true,
      dir: "C:\\Program Files\\LLVM\\bin",
      fromEnv: false,
      staleEnv: false,
    });

    const fromScoop = findLibclang({
      platform: "win32",
      env: { PATH: "", USERPROFILE: "C:\\Users\\Demo" },
      existsSync: (p) => p === "C:\\Users\\Demo\\scoop\\apps\\llvm\\current\\bin\\libclang.dll",
    });
    expect(fromScoop).toMatchObject({
      found: true,
      dir: "C:\\Users\\Demo\\scoop\\apps\\llvm\\current\\bin",
    });

    const missing = findLibclang({
      platform: "win32",
      env: { PATH: "" },
      existsSync: () => false,
    });
    expect(missing.found).toBe(false);
  });

  it("finds VS-bundled CMake when cmake is not on PATH", () => {
    const vsPath = "D:\\VisualStudio\\2022\\Community";
    const expectedCmake =
      `${vsPath}\\Common7\\IDE\\CommonExtensions\\Microsoft\\CMake\\CMake\\bin\\cmake.exe`;
    const res = findCmake({
      platform: "win32",
      env: {},
      vsInstallPaths: [vsPath],
      runCapture: () => ({ ok: false, status: 1, stdout: "", stderr: "not found" }),
      existsSync: (p) => p === expectedCmake,
    });
    expect(res.found).toBe(true);
    expect(res.onPath).toBe(false);
    expect(res.dir).toContain("CMake\\bin");
  });

  it("checks WebView2 on Windows and WebKitGTK on Linux", () => {
    const winOk = checkWebView({
      platform: "win32",
      runCapture: (cmd, args) =>
        cmd === "reg" && args[1].includes("WOW6432Node")
          ? { ok: true, status: 0, stdout: "    pv    REG_SZ    158.0.4370.45", stderr: "" }
          : { ok: false, status: 1, stdout: "", stderr: "" },
    });
    expect(winOk).toMatchObject({ ok: true, detail: "WebView2 Runtime 158.0.4370.45" });

    const linuxMissing = checkWebView({
      platform: "linux",
      runCapture: (_cmd, args) =>
        args[1] === "alsa"
          ? { ok: true, status: 0, stdout: "", stderr: "" }
          : { ok: false, status: 1, stdout: "", stderr: "" },
    });
    expect(linuxMissing.ok).toBe(false);
    expect(linuxMissing.detail).toContain("webkit2gtk-4.1");
    expect(linuxMissing.fix).toContain("libwebkit2gtk-4.1-dev");
  });

  it("reports READY with injected LIBCLANG_PATH when Windows LLVM exists off-env", async () => {
    const vswhereExe =
      "C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";
    const llvmDll = "C:\\Program Files\\LLVM\\bin\\libclang.dll";
    const report = await runPreflightDoctor({
      rootDir: "D:\\coding_env\\py\\askoract\\desktop",
      platform: "win32",
      nodeVersion: "22.21.1",
      env: { PATH: "", "ProgramFiles(x86)": "C:\\Program Files (x86)" },
      existsSync: (p) => p === vswhereExe || p === llvmDll,
      runCapture: (cmd) => {
        if (cmd === "npm") return { ok: true, status: 0, stdout: "10.9.4", stderr: "" };
        if (cmd === "py" || cmd === "python") {
          return { ok: true, status: 0, stdout: "3.12.5", stderr: "" };
        }
        if (cmd === "rustc") {
          return { ok: true, status: 0, stdout: "rustc 1.100.0", stderr: "" };
        }
        if (cmd === "cargo") {
          return { ok: true, status: 0, stdout: "cargo 1.100.0", stderr: "" };
        }
        if (cmd === vswhereExe) {
          return { ok: true, status: 0, stdout: "D:\\VisualStudio\\2022\\Community", stderr: "" };
        }
        if (cmd === "cmake") {
          return { ok: true, status: 0, stdout: "cmake version 3.29.2", stderr: "" };
        }
        if (cmd === "reg") {
          return { ok: true, status: 0, stdout: "pv    REG_SZ    158.0.4370.45", stderr: "" };
        }
        return { ok: false, status: 1, stdout: "", stderr: "" };
      },
      getModelStatus: async () => ({
        phase: "installed",
        progress: 100,
        installed: true,
        downloaded: true,
        installedPath: "C:\\Users\\Demo\\AppData\\Roaming\\com.askoract.desktop\\ggml-tiny.bin",
        stagingPath: "D:\\coding_env\\py\\askoract\\desktop\\models\\ggml-tiny.bin",
      }),
    });

    expect(report.tauriReady).toBe(true);
    expect(report.apiReady).toBe(true);
    expect(report.modelReady).toBe(true);
    expect(report.envOverrides.LIBCLANG_PATH).toBe("C:\\Program Files\\LLVM\\bin");
    expect(formatDoctorReport(report)).toContain("Tauri native window: READY");
  });

  it("refuses auto-install in --setup without confirmation and runs only when confirmed", async () => {
    const fakeReport = {
      platform: "win32",
      checks: [
        {
          id: "libclang",
          label: "libclang / LIBCLANG_PATH",
          status: /** @type {const} */ ("MISSING"),
          requiredForTauri: true,
          detail: "libclang.dll not found",
          fix: "winget install --id LLVM.LLVM -e",
          setupId: "llvm",
        },
      ],
      tauriReady: false,
      apiReady: true,
      modelReady: true,
      allReady: false,
      envOverrides: {},
      missing: [
        {
          id: "libclang",
          label: "libclang / LIBCLANG_PATH",
          status: /** @type {const} */ ("MISSING"),
          requiredForTauri: true,
          detail: "libclang.dll not found",
          fix: "winget install --id LLVM.LLVM -e",
          setupId: "llvm",
        },
      ],
    };

    const plan = buildSetupPlan(fakeReport, { existsSync: () => false });
    expect(plan).toHaveLength(1);
    expect(plan[0]?.command).toBe("winget");

    const execStep = vi.fn().mockResolvedValue(0);
    const nonInteractiveCode = await runDoctorSetup(fakeReport, {
      yes: false,
      isTTY: false,
      execStep,
    });
    expect(nonInteractiveCode).toBe(1);
    expect(execStep).not.toHaveBeenCalled();

    const declinedCode = await runDoctorSetup(fakeReport, {
      yes: false,
      isTTY: true,
      promptConfirm: async () => false,
      execStep,
    });
    expect(declinedCode).toBe(1);
    expect(execStep).not.toHaveBeenCalled();
  });
});

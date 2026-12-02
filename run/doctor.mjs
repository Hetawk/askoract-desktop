#!/usr/bin/env node
/**
 * Cross-platform preflight doctor and guided setup for AskOrAct Desktop.
 *
 * Checks Node/npm, Python venv/API deps, Rust toolchain, libclang / LIBCLANG_PATH,
 * C/C++ build tools (MSVC on Windows), CMake, WebView2/WebKitGTK, and the local
 * Whisper model status (via scripts/whisper-model.mjs).
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { pythonCandidates } from "./backend.mjs";
import { resolveModelStatus } from "../scripts/whisper-model.mjs";

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEBVIEW2_GUID = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

/**
 * Default command runner capturing stdout/stderr without throwing.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv, shell?: boolean, timeoutMs?: number }} [opts]
 * @returns {{ ok: boolean, status: number | null, stdout: string, stderr: string }}
 */
export function defaultRunCapture(command, args, opts = {}) {
  try {
    const stdout = execFileSync(command, args, {
      cwd: opts.cwd ?? DEFAULT_ROOT,
      env: opts.env ?? process.env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      shell: Boolean(opts.shell),
      timeout: opts.timeoutMs ?? 8_000,
      windowsHide: true,
    });
    return { ok: true, status: 0, stdout: stdout.trim(), stderr: "" };
  } catch (err) {
    const e = /** @type {{ status?: number, stdout?: string, stderr?: string, message?: string }} */ (
      err
    );
    return {
      ok: false,
      status: typeof e?.status === "number" ? e.status : null,
      stdout: typeof e?.stdout === "string" ? e.stdout.trim() : "",
      stderr:
        typeof e?.stderr === "string" && e.stderr.trim()
          ? e.stderr.trim()
          : e?.message ?? "",
    };
  }
}

/**
 * @param {{
 *   platform?: string,
 *   env?: NodeJS.ProcessEnv,
 *   existsSync?: (p: string) => boolean,
 *   runCapture?: typeof defaultRunCapture,
 * }} [opts]
 * @returns {string[]}
 */
export function findVisualStudioInstallPaths({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
  runCapture = defaultRunCapture,
} = {}) {
  if (platform !== "win32") return [];
  const vswhereCandidates = [
    path.win32.join(
      env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
      "Microsoft Visual Studio",
      "Installer",
      "vswhere.exe",
    ),
    path.win32.join(
      env.ProgramFiles || "C:\\Program Files",
      "Microsoft Visual Studio",
      "Installer",
      "vswhere.exe",
    ),
  ];

  for (const vswhere of vswhereCandidates) {
    if (!existsSync(vswhere)) continue;
    const res = runCapture(vswhere, [
      "-latest",
      "-products",
      "*",
      "-requires",
      "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
      "-property",
      "installationPath",
    ]);
    if (res.ok && res.stdout) {
      return res.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
  }
  return [];
}

/**
 * Locate libclang shared library across standard OS paths and env vars.
 * Pure & dependency-injected for unit tests.
 *
 * @param {{
 *   platform?: string,
 *   env?: NodeJS.ProcessEnv,
 *   existsSync?: (p: string) => boolean,
 *   readdirSync?: (p: string) => string[],
 *   vsInstallPaths?: string[],
 *   runCapture?: typeof defaultRunCapture,
 * }} [opts]
 */
export function findLibclang({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
  readdirSync = (dir) => fs.readdirSync(dir),
  vsInstallPaths = [],
  runCapture = defaultRunCapture,
} = {}) {
  if (platform === "win32") {
    const resolveWinDir = (candidate) => {
      if (!candidate) return null;
      const trimmed = candidate.trim().replace(/^"+|"+$/g, "");
      if (!trimmed) return null;
      if (/\.(dll)$/i.test(trimmed)) {
        return existsSync(trimmed)
          ? { dir: path.win32.dirname(trimmed), file: trimmed }
          : null;
      }
      for (const name of ["libclang.dll", "clang.dll"]) {
        const full = path.win32.join(trimmed, name);
        if (existsSync(full)) {
          return { dir: trimmed, file: full };
        }
      }
      return null;
    };

    const envRaw = env.LIBCLANG_PATH || "";
    const fromEnv = resolveWinDir(envRaw);
    if (fromEnv) {
      return {
        found: true,
        dir: fromEnv.dir,
        file: fromEnv.file,
        fromEnv: true,
        staleEnv: false,
      };
    }

    const candidates = [
      "C:\\Program Files\\LLVM\\bin",
      "C:\\Program Files (x86)\\LLVM\\bin",
      "D:\\Program Files\\LLVM\\bin",
      "D:\\LLVM\\bin",
      "D:\\Apps\\LLVM\\bin",
      env.LOCALAPPDATA ? path.win32.join(env.LOCALAPPDATA, "Programs", "LLVM", "bin") : "",
      env.LOCALAPPDATA ? path.win32.join(env.LOCALAPPDATA, "Programs", "LLVM", "LLVM", "bin") : "",
      path.win32.join(
        env.ProgramData || "C:\\ProgramData",
        "chocolatey",
        "lib",
        "llvm",
        "tools",
        "llvm",
        "bin",
      ),
      path.win32.join(env.ProgramData || "C:\\ProgramData", "chocolatey", "bin"),
      env.USERPROFILE
        ? path.win32.join(env.USERPROFILE, "scoop", "apps", "llvm", "current", "bin")
        : "",
      env.USERPROFILE
        ? path.win32.join(
            env.USERPROFILE,
            "scoop",
            "apps",
            "llvm-minimal",
            "current",
            "bin",
          )
        : "",
      env.USERPROFILE ? path.win32.join(env.USERPROFILE, "scoop", "shims") : "",
    ];

    for (const vsPath of vsInstallPaths) {
      candidates.push(
        path.win32.join(vsPath, "VC", "Tools", "Llvm", "x64", "bin"),
        path.win32.join(vsPath, "VC", "Tools", "Llvm", "bin"),
        path.win32.join(vsPath, "VC", "Tools", "Llvm", "ARM64", "bin"),
      );
    }

    for (const entry of (env.PATH || "").split(";")) {
      if (entry.trim()) candidates.push(entry.trim());
    }

    const seen = new Set();
    for (const dir of candidates) {
      if (!dir) continue;
      const key = dir.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = resolveWinDir(dir);
      if (hit) {
        return {
          found: true,
          dir: hit.dir,
          file: hit.file,
          fromEnv: false,
          staleEnv: Boolean(envRaw.trim()),
        };
      }
    }

    return {
      found: false,
      dir: null,
      file: null,
      fromEnv: false,
      staleEnv: Boolean(envRaw.trim()),
    };
  }

  if (platform === "darwin") {
    const envRaw = env.LIBCLANG_PATH || "";
    const directCandidates = [
      envRaw,
      "/Library/Developer/CommandLineTools/usr/lib/libclang.dylib",
      "/Library/Developer/CommandLineTools/usr/lib",
      "/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib/libclang.dylib",
      "/opt/homebrew/opt/llvm/lib/libclang.dylib",
      "/usr/local/opt/llvm/lib/libclang.dylib",
    ];
    for (const candidate of directCandidates) {
      if (!candidate) continue;
      const file = candidate.endsWith(".dylib")
        ? candidate
        : path.posix.join(candidate, "libclang.dylib");
      if (existsSync(file)) {
        return {
          found: true,
          dir: path.posix.dirname(file),
          file,
          fromEnv: candidate === envRaw,
          staleEnv: Boolean(envRaw.trim()) && candidate !== envRaw,
        };
      }
    }
    const xcrun = runCapture("xcrun", ["--find", "clang"]);
    if (xcrun.ok && xcrun.stdout) {
      return {
        found: true,
        dir: path.posix.dirname(xcrun.stdout),
        file: xcrun.stdout,
        fromEnv: false,
        staleEnv: Boolean(envRaw.trim()),
      };
    }
    return {
      found: false,
      dir: null,
      file: null,
      fromEnv: false,
      staleEnv: Boolean(envRaw.trim()),
    };
  }

  // Linux / Unix
  const envRaw = env.LIBCLANG_PATH || "";
  const findSoInDir = (dir) => {
    try {
      const entries = readdirSync(dir);
      const match = entries.find((name) => /^libclang.*\.so/.test(name));
      return match ? path.posix.join(dir, match) : null;
    } catch {
      return null;
    }
  };
  if (envRaw) {
    if (existsSync(envRaw) && /\.so/.test(envRaw)) {
      return {
        found: true,
        dir: path.posix.dirname(envRaw),
        file: envRaw,
        fromEnv: true,
        staleEnv: false,
      };
    }
    const inEnvDir = findSoInDir(envRaw);
    if (inEnvDir) {
      return {
        found: true,
        dir: envRaw,
        file: inEnvDir,
        fromEnv: true,
        staleEnv: false,
      };
    }
  }

  const linuxDirs = [
    "/usr/lib/x86_64-linux-gnu",
    "/usr/lib/aarch64-linux-gnu",
    "/usr/lib64",
    "/usr/lib",
  ];
  try {
    for (const entry of readdirSync("/usr/lib")) {
      if (/^llvm-\d+/.test(entry)) {
        linuxDirs.unshift(`/usr/lib/${entry}/lib`);
      }
    }
  } catch {
    // ignore missing /usr/lib
  }
  for (const dir of linuxDirs) {
    const hit = findSoInDir(dir);
    if (hit) {
      return {
        found: true,
        dir,
        file: hit,
        fromEnv: false,
        staleEnv: Boolean(envRaw.trim()),
      };
    }
  }
  return {
    found: false,
    dir: null,
    file: null,
    fromEnv: false,
    staleEnv: Boolean(envRaw.trim()),
  };
}

/**
 * @param {{
 *   platform?: string,
 *   env?: NodeJS.ProcessEnv,
 *   existsSync?: (p: string) => boolean,
 *   vsInstallPaths?: string[],
 *   runCapture?: typeof defaultRunCapture,
 * }} [opts]
 */
export function findCmake({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
  vsInstallPaths = [],
  runCapture = defaultRunCapture,
} = {}) {
  const onPath = runCapture("cmake", ["--version"], { shell: platform === "win32" });
  if (onPath.ok) {
    const version = onPath.stdout.split(/\r?\n/)[0] || "cmake";
    return { found: true, onPath: true, dir: null, detail: version };
  }
  if (platform === "win32") {
    const candidates = [
      ...vsInstallPaths.map((vs) =>
        path.win32.join(
          vs,
          "Common7",
          "IDE",
          "CommonExtensions",
          "Microsoft",
          "CMake",
          "CMake",
          "bin",
          "cmake.exe",
        ),
      ),
      "C:\\Program Files\\CMake\\bin\\cmake.exe",
      "D:\\CMake\\bin\\cmake.exe",
      env.ProgramData
        ? path.win32.join(env.ProgramData, "chocolatey", "bin", "cmake.exe")
        : "",
    ].filter(Boolean);
    for (const exe of candidates) {
      if (existsSync(exe)) {
        return {
          found: true,
          onPath: false,
          dir: path.win32.dirname(exe),
          detail: `${exe} (added to PATH for Tauri)`,
        };
      }
    }
  }
  return { found: false, onPath: false, dir: null, detail: "cmake not found" };
}

/**
 * @param {{
 *   platform?: string,
 *   env?: NodeJS.ProcessEnv,
 *   existsSync?: (p: string) => boolean,
 *   runCapture?: typeof defaultRunCapture,
 * }} [opts]
 */
export function checkWebView({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
  runCapture = defaultRunCapture,
} = {}) {
  if (platform === "win32") {
    const regKeys = [
      `HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2_GUID}`,
      `HKLM\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2_GUID}`,
      `HKCU\\Software\\Microsoft\\EdgeUpdate\\Clients\\${WEBVIEW2_GUID}`,
    ];
    for (const key of regKeys) {
      const res = runCapture("reg", ["query", key, "/v", "pv"]);
      if (res.ok) {
        const match = /pv\s+REG_SZ\s+(\S+)/i.exec(res.stdout);
        return {
          ok: true,
          detail: match ? `WebView2 Runtime ${match[1]}` : "WebView2 Runtime registered",
        };
      }
    }
    const folders = [
      path.win32.join(
        env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
        "Microsoft",
        "EdgeWebView",
        "Application",
      ),
      path.win32.join(
        env.ProgramFiles || "C:\\Program Files",
        "Microsoft",
        "EdgeWebView",
        "Application",
      ),
    ];
    for (const folder of folders) {
      if (existsSync(folder)) {
        return { ok: true, detail: `WebView2 found at ${folder}` };
      }
    }
    return {
      ok: false,
      detail: "Microsoft Edge WebView2 Runtime not detected",
      fix: "winget install --id Microsoft.EdgeWebView2Runtime -e --source winget --accept-package-agreements --accept-source-agreements",
      setupId: "webview2",
    };
  }

  if (platform === "darwin") {
    return { ok: true, detail: "macOS system WebKit" };
  }

  const webkit = runCapture("pkg-config", ["--exists", "webkit2gtk-4.1"]);
  const alsa = runCapture("pkg-config", ["--exists", "alsa"]);
  if (webkit.ok && alsa.ok) {
    return { ok: true, detail: "webkit2gtk-4.1 and alsa found via pkg-config" };
  }
  const missing = [!webkit.ok ? "webkit2gtk-4.1" : "", !alsa.ok ? "alsa" : ""]
    .filter(Boolean)
    .join(", ");
  return {
    ok: false,
    detail: `Missing system libraries: ${missing}`,
    fix: "sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev libasound2-dev librsvg2-dev",
    setupId: "linux-deps",
  };
}

/**
 * Run all preflight checks without mutating system state.
 * @param {{
 *   rootDir?: string,
 *   platform?: string,
 *   env?: NodeJS.ProcessEnv,
 *   nodeVersion?: string,
 *   existsSync?: (p: string) => boolean,
 *   readdirSync?: (p: string) => string[],
 *   runCapture?: typeof defaultRunCapture,
 *   getModelStatus?: typeof resolveModelStatus,
 * }} [opts]
 */
export async function runPreflightDoctor(opts = {}) {
  const rootDir = opts.rootDir ?? DEFAULT_ROOT;
  const platform = opts.platform ?? process.platform;
  const env = opts.env ?? process.env;
  const nodeVersion = opts.nodeVersion ?? process.versions.node;
  const existsSync = opts.existsSync ?? fs.existsSync;
  const readdirSync = opts.readdirSync ?? ((dir) => fs.readdirSync(dir));
  const runCapture = opts.runCapture ?? defaultRunCapture;
  const getModelStatus = opts.getModelStatus ?? resolveModelStatus;
  const isWin = platform === "win32";

  /** @type {Array<{
   *   id: string,
   *   label: string,
   *   status: "PASS" | "MISSING",
   *   requiredForTauri: boolean,
   *   detail: string,
   *   fix?: string,
   *   setupId?: string,
   * }>} */
  const checks = [];
  /** @type {Record<string, string>} */
  const envOverrides = {};

  // 1. Node / npm
  const majorNode = Number.parseInt(nodeVersion.split(".")[0] || "0", 10);
  const npmRes = runCapture("npm", ["--version"], { shell: isWin, env });
  if (majorNode >= 18 && npmRes.ok) {
    checks.push({
      id: "node",
      label: "Node.js / npm",
      status: "PASS",
      requiredForTauri: true,
      detail: `node v${nodeVersion}, npm ${npmRes.stdout}`,
    });
  } else {
    checks.push({
      id: "node",
      label: "Node.js / npm",
      status: "MISSING",
      requiredForTauri: true,
      detail: npmRes.ok
        ? `node v${nodeVersion} is older than 18`
        : "npm command not available",
      fix: isWin
        ? "winget install --id OpenJS.NodeJS.LTS -e"
        : platform === "darwin"
          ? "brew install node@22"
          : "Install Node.js 20+ (e.g. via nvm or distro packages)",
    });
  }

  // 2. Python venv / API deps
  const parentRoot = path.resolve(rootDir, "..");
  const parentSrc = path.join(parentRoot, "src");
  const pyProbeCode =
    "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 2);";
  const apiProbeCode = [
    "import sys",
    "sys.exit(2) if sys.version_info < (3, 10) else None",
    "sys.path.insert(0, sys.argv[1])",
    "import fastapi, uvicorn, agent.api.agent_api",
    'print(".".join(map(str, sys.version_info[:3])))',
  ].join("; ");

  const candidates = pythonCandidates({ rootDir, platform, existsSync });
  let pythonHealthy = null;
  let pythonInterpreterOnly = null;
  for (const candidate of candidates) {
    const apiRes = runCapture(
      candidate.command,
      [...candidate.args, "-c", apiProbeCode, parentSrc],
      { cwd: rootDir, env, shell: false },
    );
    if (apiRes.ok) {
      pythonHealthy = {
        label: [candidate.command, ...candidate.args].join(" "),
        version: apiRes.stdout.split(/\r?\n/)[0] || "3.10+",
      };
      break;
    }
    if (!pythonInterpreterOnly) {
      const pyRes = runCapture(candidate.command, [...candidate.args, "-c", pyProbeCode], {
        cwd: rootDir,
        env,
        shell: false,
      });
      if (pyRes.ok) {
        pythonInterpreterOnly = [candidate.command, ...candidate.args].join(" ");
      }
    }
  }

  if (pythonHealthy) {
    checks.push({
      id: "python",
      label: "Python / API deps",
      status: "PASS",
      requiredForTauri: false,
      detail: `Python ${pythonHealthy.version} (${pythonHealthy.label}) with FastAPI + agent API`,
    });
  } else {
    const fix = isWin
      ? "py -3 -m venv ..\\.venv && ..\\.venv\\Scripts\\python.exe -m pip install -e \"..[api,database]\""
      : "python3 -m venv ../.venv && ../.venv/bin/python -m pip install -e '..[api,database]'";
    checks.push({
      id: "python",
      label: "Python / API deps",
      status: "MISSING",
      requiredForTauri: false,
      detail: pythonInterpreterOnly
        ? `Python found (${pythonInterpreterOnly}), missing fastapi/uvicorn/askoract API package`
        : "Python 3.10+ with AskOrAct API dependencies not found",
      fix,
      setupId: pythonInterpreterOnly ? "python-venv" : undefined,
    });
  }

  // 3. Rust toolchain (rustc + cargo)
  const rustcRes = runCapture("rustc", ["--version"], { shell: isWin, env });
  const cargoRes = runCapture("cargo", ["--version"], { shell: isWin, env });
  if (rustcRes.ok && cargoRes.ok) {
    checks.push({
      id: "rust",
      label: "Rust toolchain",
      status: "PASS",
      requiredForTauri: true,
      detail: `${rustcRes.stdout}; ${cargoRes.stdout}`,
    });
  } else {
    checks.push({
      id: "rust",
      label: "Rust toolchain",
      status: "MISSING",
      requiredForTauri: true,
      detail: !rustcRes.ok ? "rustc not found" : "cargo not found",
      fix: isWin
        ? "winget install --id Rustlang.Rustup -e --source winget --accept-package-agreements --accept-source-agreements"
        : "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh",
      setupId: isWin ? "rustup" : undefined,
    });
  }

  // 4. Visual Studio / C++ toolchain + CMake
  const vsInstallPaths = findVisualStudioInstallPaths({
    platform,
    env,
    existsSync,
    runCapture,
  });

  if (isWin) {
    const clRes =
      vsInstallPaths.length > 0
        ? { ok: true }
        : runCapture("where.exe", ["cl.exe"], { env });
    if (clRes.ok) {
      checks.push({
        id: "cpp",
        label: "MSVC build tools",
        status: "PASS",
        requiredForTauri: true,
        detail:
          vsInstallPaths[0] || "cl.exe available on PATH",
      });
    } else {
      checks.push({
        id: "cpp",
        label: "MSVC build tools",
        status: "MISSING",
        requiredForTauri: true,
        detail: "Visual Studio C++ x64/x86 build tools not found",
        fix: 'winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"',
        setupId: "msvc",
      });
    }
  } else if (platform === "darwin") {
    const xcodeRes = runCapture("xcode-select", ["-p"], { env });
    checks.push(
      xcodeRes.ok
        ? {
            id: "cpp",
            label: "Xcode Command Line Tools",
            status: "PASS",
            requiredForTauri: true,
            detail: xcodeRes.stdout,
          }
        : {
            id: "cpp",
            label: "Xcode Command Line Tools",
            status: "MISSING",
            requiredForTauri: true,
            detail: "Xcode Command Line Tools not installed",
            fix: "xcode-select --install",
            setupId: "xcode-clt",
          },
    );
  } else {
    const ccRes = runCapture("cc", ["--version"], { env });
    const pkgRes = runCapture("pkg-config", ["--version"], { env });
    checks.push(
      ccRes.ok && pkgRes.ok
        ? {
            id: "cpp",
            label: "C/C++ build tools",
            status: "PASS",
            requiredForTauri: true,
            detail: ccRes.stdout.split(/\r?\n/)[0] || "cc + pkg-config",
          }
        : {
            id: "cpp",
            label: "C/C++ build tools",
            status: "MISSING",
            requiredForTauri: true,
            detail: "Missing cc or pkg-config",
            fix: "sudo apt-get update && sudo apt-get install -y build-essential pkg-config",
            setupId: "linux-deps",
          },
    );
  }

  // 5. CMake (whisper-rs-sys)
  const cmakeInfo = findCmake({
    platform,
    env,
    existsSync,
    vsInstallPaths,
    runCapture,
  });
  if (cmakeInfo.found) {
    if (cmakeInfo.dir) {
      const sep = isWin ? ";" : ":";
      envOverrides.PATH = `${cmakeInfo.dir}${sep}${env.PATH || ""}`;
    }
    checks.push({
      id: "cmake",
      label: "CMake (whisper-rs)",
      status: "PASS",
      requiredForTauri: true,
      detail: cmakeInfo.detail,
    });
  } else {
    checks.push({
      id: "cmake",
      label: "CMake (whisper-rs)",
      status: "MISSING",
      requiredForTauri: true,
      detail: cmakeInfo.detail,
      fix: isWin
        ? "winget install --id Kitware.CMake -e --source winget --accept-package-agreements --accept-source-agreements"
        : platform === "darwin"
          ? "brew install cmake"
          : "sudo apt-get install -y cmake",
      setupId: isWin ? "cmake" : undefined,
    });
  }

  // 6. libclang / LIBCLANG_PATH (whisper-rs bindgen)
  const libclang = findLibclang({
    platform,
    env,
    existsSync,
    readdirSync,
    vsInstallPaths,
    runCapture,
  });
  if (libclang.found && libclang.dir) {
    if (!libclang.fromEnv) {
      envOverrides.LIBCLANG_PATH = libclang.dir;
    }
    const envNote = libclang.fromEnv
      ? "via LIBCLANG_PATH"
      : libclang.staleEnv
        ? "LIBCLANG_PATH env invalid; auto-resolved for Tauri"
        : "auto-detected; LIBCLANG_PATH injected for Tauri";
    checks.push({
      id: "libclang",
      label: "libclang / LIBCLANG_PATH",
      status: "PASS",
      requiredForTauri: true,
      detail: `${libclang.file} (${envNote})`,
    });
  } else {
    checks.push({
      id: "libclang",
      label: "libclang / LIBCLANG_PATH",
      status: "MISSING",
      requiredForTauri: true,
      detail: isWin
        ? "libclang.dll not found in LIBCLANG_PATH, C:\\Program Files\\LLVM\\bin, scoop, choco, or VS LLVM"
        : "libclang shared library not found",
      fix: isWin
        ? 'winget install --id LLVM.LLVM -e --source winget --accept-package-agreements --accept-source-agreements && setx LIBCLANG_PATH "C:\\Program Files\\LLVM\\bin"'
        : platform === "darwin"
          ? "xcode-select --install || brew install llvm"
          : "sudo apt-get install -y clang libclang-dev",
      setupId: isWin ? "llvm" : undefined,
    });
  }

  // 7. WebView runtime
  const webview = checkWebView({ platform, env, existsSync, runCapture });
  checks.push({
    id: "webview",
    label: isWin ? "WebView2 runtime" : platform === "darwin" ? "WebKit runtime" : "WebKitGTK / ALSA",
    status: webview.ok ? "PASS" : "MISSING",
    requiredForTauri: true,
    detail: webview.detail,
    ...(webview.fix ? { fix: webview.fix } : {}),
    ...(webview.setupId ? { setupId: webview.setupId } : {}),
  });

  // 8. Whisper model status
  let modelStatus;
  try {
    modelStatus = await getModelStatus();
  } catch (err) {
    modelStatus = {
      phase: "error",
      installed: false,
      downloaded: false,
      installedPath: "",
      stagingPath: "",
      error: err instanceof Error ? err.message : "status_failed",
    };
  }
  if (modelStatus.installed) {
    checks.push({
      id: "whisperModel",
      label: "Whisper model (ggml-tiny)",
      status: "PASS",
      requiredForTauri: false,
      detail: `installed at ${modelStatus.installedPath}`,
    });
  } else {
    checks.push({
      id: "whisperModel",
      label: "Whisper model (ggml-tiny)",
      status: "MISSING",
      requiredForTauri: false,
      detail: modelStatus.downloaded
        ? `downloaded to ${modelStatus.stagingPath} — install to ${modelStatus.installedPath}`
        : `missing (target: ${modelStatus.installedPath || "AppData/com.askoract.desktop/ggml-tiny.bin"})`,
      fix: "node scripts/whisper-model.mjs install",
      setupId: "whisper-model",
    });
  }

  const missing = checks.filter((item) => item.status === "MISSING");
  const tauriReady = checks
    .filter((item) => item.requiredForTauri)
    .every((item) => item.status === "PASS");
  const apiReady = checks.find((item) => item.id === "python")?.status === "PASS";
  const modelReady =
    checks.find((item) => item.id === "whisperModel")?.status === "PASS";
  const allReady = missing.length === 0;

  return {
    platform,
    checks,
    tauriReady,
    apiReady,
    modelReady,
    allReady,
    envOverrides,
    missing,
  };
}

/**
 * Format the preflight checklist cleanly for terminal output.
 * @param {Awaited<ReturnType<typeof runPreflightDoctor>>} report
 * @returns {string}
 */
export function formatDoctorReport(report) {
  const lines = ["AskOrAct Desktop — Preflight Doctor"];
  for (const item of report.checks) {
    const tag = item.status === "PASS" ? "[PASS]   " : "[MISSING]";
    lines.push(`${tag} ${item.label}: ${item.detail}`);
    if (item.status === "MISSING" && item.fix) {
      lines.push(`          Fix: ${item.fix}`);
    }
  }
  lines.push("");
  if (report.tauriReady) {
    lines.push("Tauri native window: READY");
  } else {
    lines.push(
      "Tauri native window: NOT READY (missing required native build tools above)",
    );
    lines.push("Single setup helper: ./commands --setup");
  }
  return lines.join("\n");
}

/**
 * Build safe, explicit setup steps for missing items.
 * Never executes automatically without explicit confirmation/flag.
 *
 * @param {Awaited<ReturnType<typeof runPreflightDoctor>>} report
 * @param {{ rootDir?: string }} [opts]
 */
export function buildSetupPlan(
  report,
  { rootDir = DEFAULT_ROOT, existsSync = fs.existsSync } = {},
) {
  const steps = [];
  const isWin = report.platform === "win32";
  const parentRoot = path.resolve(rootDir, "..");
  const hasPyproject = existsSync(path.join(parentRoot, "pyproject.toml"));

  for (const item of report.missing) {
    if (item.setupId === "llvm" && isWin) {
      steps.push({
        id: "llvm",
        label: "Install LLVM (provides libclang.dll)",
        display:
          "winget install --id LLVM.LLVM -e --source winget --silent --accept-package-agreements --accept-source-agreements",
        command: "winget",
        args: [
          "install",
          "--id",
          "LLVM.LLVM",
          "-e",
          "--source",
          "winget",
          "--silent",
          "--accept-package-agreements",
          "--accept-source-agreements",
        ],
        shell: false,
      });
    } else if (item.setupId === "cmake" && isWin) {
      steps.push({
        id: "cmake",
        label: "Install CMake",
        display:
          "winget install --id Kitware.CMake -e --source winget --silent --accept-package-agreements --accept-source-agreements",
        command: "winget",
        args: [
          "install",
          "--id",
          "Kitware.CMake",
          "-e",
          "--source",
          "winget",
          "--silent",
          "--accept-package-agreements",
          "--accept-source-agreements",
        ],
        shell: false,
      });
    } else if (item.setupId === "rustup" && isWin) {
      steps.push({
        id: "rustup",
        label: "Install Rustup (rustc + cargo)",
        display:
          "winget install --id Rustlang.Rustup -e --source winget --silent --accept-package-agreements --accept-source-agreements",
        command: "winget",
        args: [
          "install",
          "--id",
          "Rustlang.Rustup",
          "-e",
          "--source",
          "winget",
          "--silent",
          "--accept-package-agreements",
          "--accept-source-agreements",
        ],
        shell: false,
      });
    } else if (item.setupId === "webview2" && isWin) {
      steps.push({
        id: "webview2",
        label: "Install Microsoft Edge WebView2 Runtime",
        display:
          "winget install --id Microsoft.EdgeWebView2Runtime -e --source winget --silent --accept-package-agreements --accept-source-agreements",
        command: "winget",
        args: [
          "install",
          "--id",
          "Microsoft.EdgeWebView2Runtime",
          "-e",
          "--source",
          "winget",
          "--silent",
          "--accept-package-agreements",
          "--accept-source-agreements",
        ],
        shell: false,
      });
    } else if (item.setupId === "python-venv" && hasPyproject) {
      steps.push({
        id: "python-venv",
        label: "Create AskOrAct Python venv and install [api,database]",
        display: isWin
          ? 'py -3 -m venv ..\\.venv && ..\\.venv\\Scripts\\python.exe -m pip install -e "..[api,database]"'
          : "python3 -m venv ../.venv && ../.venv/bin/python -m pip install -e '..[api,database]'",
        command: isWin ? "py" : "python3",
        args: isWin
          ? ["-3", "-m", "venv", path.join(parentRoot, ".venv")]
          : ["-m", "venv", path.join(parentRoot, ".venv")],
        postStep: {
          command: isWin
            ? path.join(parentRoot, ".venv", "Scripts", "python.exe")
            : path.join(parentRoot, ".venv", "bin", "python"),
          args: ["-m", "pip", "install", "-e", `${parentRoot}[api,database]`],
        },
        shell: false,
      });
    } else if (item.setupId === "whisper-model") {
      steps.push({
        id: "whisper-model",
        label: "Download and verify Whisper ggml-tiny.bin into app data",
        display: "node scripts/whisper-model.mjs install",
        command: process.execPath,
        args: [path.join(rootDir, "scripts", "whisper-model.mjs"), "install"],
        shell: false,
      });
    }
  }
  return steps;
}

function runCommandInherited(command, args, { cwd = DEFAULT_ROOT, shell = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: "inherit",
      env: process.env,
      shell,
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function promptYesNo(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(/^(y|yes)$/i.test(answer.trim()));
    });
  });
}

/**
 * Guided setup runner — only runs installs with explicit confirmation (--yes or interactive [y/N]).
 * @param {Awaited<ReturnType<typeof runPreflightDoctor>>} report
 * @param {{
 *   yes?: boolean,
 *   isTTY?: boolean,
 *   rootDir?: string,
 *   promptConfirm?: (q: string) => Promise<boolean>,
 *   execStep?: (cmd: string, args: string[], opts?: { cwd?: string, shell?: boolean }) => Promise<number>,
 * }} [opts]
 */
export async function runDoctorSetup(report, opts = {}) {
  const rootDir = opts.rootDir ?? DEFAULT_ROOT;
  const isTTY = opts.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const promptConfirm = opts.promptConfirm ?? promptYesNo;
  const execStep = opts.execStep ?? runCommandInherited;

  console.log(formatDoctorReport(report));
  console.log("");

  const steps = buildSetupPlan(report, { rootDir });
  const manualOnly = report.missing.filter((item) => !item.setupId || !steps.some((s) => s.id === item.setupId));

  if (steps.length === 0 && manualOnly.length === 0) {
    console.log("Everything needed for AskOrAct Desktop is already installed.");
    return 0;
  }

  if (manualOnly.length > 0) {
    console.log("Manual prerequisites (install manually if missing):");
    for (const item of manualOnly) {
      console.log(`- ${item.label}: ${item.fix || item.detail}`);
    }
    console.log("");
  }

  if (steps.length === 0) {
    return 1;
  }

  console.log("Planned safe setup commands:");
  for (const step of steps) {
    console.log(`  • ${step.label}`);
    console.log(`    ${step.display}`);
  }
  console.log("");

  let approved = Boolean(opts.yes);
  if (!approved) {
    if (!isTTY) {
      console.error(
        "Refusing to install system software without explicit confirmation. Re-run with: ./commands --setup --yes",
      );
      return 1;
    }
    approved = await promptConfirm("Proceed with running these setup commands? [y/N] ");
    if (!approved) {
      console.log("Setup cancelled; nothing was installed.");
      return 1;
    }
  }

  for (const step of steps) {
    console.log(`Running: ${step.display}`);
    const code = await execStep(step.command, step.args, {
      cwd: rootDir,
      shell: step.shell,
    });
    if (code !== 0) {
      console.error(`Setup step failed (${step.id}, exit code ${code}).`);
      return code;
    }
    if (step.postStep) {
      const postCode = await execStep(step.postStep.command, step.postStep.args, {
        cwd: rootDir,
        shell: false,
      });
      if (postCode !== 0) {
        console.error(`Setup step failed (${step.id} post-step, exit code ${postCode}).`);
        return postCode;
      }
    }
  }

  console.log("");
  const after = await runPreflightDoctor({ rootDir });
  console.log(formatDoctorReport(after));
  return after.tauriReady ? 0 : 1;
}

// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  buildCaptureSurfaceEnv,
  buildTauriReuseViteConfig,
  classifyApiHealth,
  decideFrontend,
  inspectVitePort,
  parseArgv,
} from "./commands.mjs";

describe("run/commands orchestrator logic", () => {
  it("only reuses APIs that advertise selected-model routing", () => {
    expect(
      classifyApiHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({
          ok: true,
          clinical_readiness: false,
          feedback_model_selection_supported: true,
          feedback_model_status_supported: true,
        }),
      }),
    ).toBe("ready");
    expect(
      classifyApiHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({
          ok: true,
          clinical_readiness: false,
          feedback_model_selection_supported: true,
        }),
      }),
    ).toBe("outdated");
    expect(
      classifyApiHealth({
        ok: true,
        statusCode: 200,
        body: JSON.stringify({ ok: true, clinical_readiness: false }),
      }),
    ).toBe("outdated");
    expect(
      classifyApiHealth({ ok: true, statusCode: 503, body: '{"ok":true}' }),
    ).toBe("unavailable");
  });

  it("parses unified ./commands subcommands and flags", () => {
    expect(parseArgv([])).toEqual({ command: "dev", forward: [] });
    expect(parseArgv(["--web"])).toEqual({ command: "dev", forward: ["--web"] });
    expect(parseArgv(["--vite"])).toEqual({ command: "dev", forward: ["--vite"] });
    expect(parseArgv(["--tauri"])).toEqual({ command: "dev", forward: ["--tauri"] });
    expect(parseArgv(["dev", "--web"])).toEqual({ command: "dev", forward: ["--web"] });
    expect(parseArgv(["doctor", "--json"])).toEqual({ command: "doctor", forward: ["--json"] });
    expect(parseArgv(["--doctor"])).toEqual({ command: "doctor", forward: [] });
    expect(parseArgv(["--setup", "--yes"])).toEqual({ command: "setup", forward: ["--yes"] });
    expect(parseArgv(["setup", "--yes"])).toEqual({ command: "setup", forward: ["--yes"] });
    expect(parseArgv(["backend", "--check-config"])).toEqual({
      command: "backend",
      forward: ["--check-config"],
    });
    expect(parseArgv(["build"])).toEqual({ command: "build", forward: [] });
    expect(parseArgv(["check"])).toEqual({ command: "check", forward: [] });
    expect(parseArgv(["clean"])).toEqual({ command: "clean", forward: [] });
    expect(parseArgv(["--help"])).toEqual({ command: "help", forward: [] });
  });

  it("launches Tauri by default when ready and falls back explicitly when missing", () => {
    expect(decideFrontend({ args: [], tauriReady: true })).toEqual({
      ok: true,
      frontend: "tauri",
      fallback: false,
    });
    expect(decideFrontend({ args: [], tauriReady: false })).toEqual({
      ok: true,
      frontend: "vite",
      fallback: true,
    });
    expect(decideFrontend({ args: ["--web"], tauriReady: true })).toEqual({
      ok: true,
      frontend: "vite",
      fallback: false,
    });
    expect(decideFrontend({ args: ["--vite"], tauriReady: true })).toEqual({
      ok: true,
      frontend: "vite",
      fallback: false,
    });
    expect(decideFrontend({ args: ["--tauri"], tauriReady: false })).toMatchObject({
      ok: false,
      printDoctor: true,
    });
    expect(decideFrontend({ args: ["--tauri", "--web"], tauriReady: true })).toMatchObject({
      ok: false,
      printDoctor: false,
    });
  });

  it("detects healthy AskOrAct Vite vs occupied port vs free port on 1420", async () => {
    await expect(
      inspectVitePort({
        probeHttp: async (url) =>
          url.endsWith("/status")
            ? {
                ok: true,
                statusCode: 200,
                body: JSON.stringify({ phase: "installed", installedPath: "x" }),
              }
            : { ok: false, statusCode: 0, body: "" },
        probeTcp: async () => false,
      }),
    ).resolves.toBe("askoract");

    await expect(
      inspectVitePort({
        probeHttp: async () => ({ ok: true, statusCode: 200, body: "<html>Other app</html>" }),
        probeTcp: async (host) => host === "127.0.0.1",
      }),
    ).resolves.toBe("occupied");

    await expect(
      inspectVitePort({
        probeHttp: async () => ({ ok: false, statusCode: 0, body: "" }),
        probeTcp: async () => false,
      }),
    ).resolves.toBe("free");
  });

  it("clears beforeDevCommand when reusing running Vite for tauri dev", () => {
    expect(buildTauriReuseViteConfig()).toEqual({
      build: {
        beforeDevCommand: null,
        devUrl: "http://127.0.0.1:1420",
      },
    });
  });

  it("marks intentional --web Vite as web and Tauri-dev Vite as tauri-dev", () => {
    expect(buildCaptureSurfaceEnv("vite")).toEqual({
      VITE_ASKORACT_SURFACE: "web",
    });
    expect(buildCaptureSurfaceEnv("tauri")).toEqual({
      VITE_ASKORACT_SURFACE: "tauri-dev",
    });
  });
});

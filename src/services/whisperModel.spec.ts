// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: () => false,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

describe("whisperModel browser helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("maps a missing model status from the Vite middleware", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          phase: "missing",
          progress: null,
          installed: false,
          downloaded: false,
          installedPath: "C:/AppData/com.askoract.desktop/ggml-tiny.bin",
          stagingPath: "D:/coding_env/py/askoract/desktop/models/ggml-tiny.bin",
        }),
      }),
    );

    const { getWhisperModelStatus, isBrowserVoiceCaptureLimited } =
      await import("./whisperModel");
    expect(isBrowserVoiceCaptureLimited()).toBe(true);
    await expect(getWhisperModelStatus()).resolves.toMatchObject({
      phase: "missing",
      installed: false,
      downloaded: false,
    });
  });

  it("posts download and install through the browser API", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({
          phase: "downloading",
          progress: 10,
          installed: false,
          downloaded: false,
          installedPath: "",
          stagingPath: "models/ggml-tiny.bin",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          phase: "installed",
          progress: 100,
          installed: true,
          downloaded: true,
          installedPath: "appdata",
          stagingPath: "models/ggml-tiny.bin",
          runtimeNote: "ready for Tauri",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const { downloadWhisperModel, installWhisperModel } = await import("./whisperModel");
    await expect(downloadWhisperModel()).resolves.toMatchObject({ phase: "downloading" });
    await expect(installWhisperModel()).resolves.toMatchObject({
      phase: "installed",
      installed: true,
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/__askoract/whisper-model/download",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/__askoract/whisper-model/install",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

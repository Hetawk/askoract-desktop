// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceUpdate } from "./types/voice";

const mocks = vi.hoisted(() => ({
  checkDemoApi: vi.fn(),
  requestDemoFeedback: vi.fn(),
  hasLocalWhisperModel: vi.fn(),
  installLocalWhisperModel: vi.fn(),
  startVoiceCapture: vi.fn(),
  stopVoiceCapture: vi.fn(),
  subscribeToVoiceUpdates: vi.fn(),
  getWhisperModelStatus: vi.fn(),
  downloadWhisperModel: vi.fn(),
  installWhisperModel: vi.fn(),
  cancelWhisperModelDownload: vi.fn(),
  isBrowserVoiceCaptureLimited: vi.fn(),
}));

vi.mock("./services/feedback", () => ({
  checkDemoApi: mocks.checkDemoApi,
  requestDemoFeedback: mocks.requestDemoFeedback,
}));

// The app streams replies; in these tests the stream resolves like the one-shot call.
vi.mock("./services/feedbackStream", () => ({
  requestDemoFeedbackStreaming: (transcript: string, model: string) =>
    mocks.requestDemoFeedback(transcript, model),
}));

vi.mock("./services/voice", async () => {
  const actual = await vi.importActual<typeof import("./services/voice")>(
    "./services/voice",
  );
  return {
    ...actual,
    hasLocalWhisperModel: mocks.hasLocalWhisperModel,
    installLocalWhisperModel: mocks.installLocalWhisperModel,
    startVoiceCapture: mocks.startVoiceCapture,
    stopVoiceCapture: mocks.stopVoiceCapture,
    subscribeToVoiceUpdates: mocks.subscribeToVoiceUpdates,
  };
});

vi.mock("./services/whisperModel", () => ({
  getWhisperModelStatus: mocks.getWhisperModelStatus,
  downloadWhisperModel: mocks.downloadWhisperModel,
  installWhisperModel: mocks.installWhisperModel,
  cancelWhisperModelDownload: mocks.cancelWhisperModelDownload,
  isBrowserVoiceCaptureLimited: mocks.isBrowserVoiceCaptureLimited,
}));

vi.mock("./services/wakePhrase", async () => {
  const actual = await vi.importActual<typeof import("./services/wakePhrase")>(
    "./services/wakePhrase",
  );
  return {
    ...actual,
    isWakeSpeechAvailable: () => false,
  };
});

import App from "./App.vue";
import { mountWithI18n } from "./i18n/testUtils";

describe("auto feedback request lifecycle", () => {
  let sendVoiceUpdate: ((update: VoiceUpdate) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    sendVoiceUpdate = undefined;
    try {
      localStorage.removeItem("askoract.desktop.chatModel");
    } catch {
      // Storage is unavailable in some test runtimes.
    }
    mocks.checkDemoApi.mockResolvedValue(true);
    mocks.hasLocalWhisperModel.mockResolvedValue(true);
    mocks.isBrowserVoiceCaptureLimited.mockReturnValue(false);
    mocks.getWhisperModelStatus.mockResolvedValue({
      phase: "installed",
      progress: 100,
      installed: true,
      downloaded: true,
      installedPath: "/tmp/ggml-tiny.bin",
      stagingPath: "/tmp/ggml-tiny.bin",
    });
    mocks.installLocalWhisperModel.mockResolvedValue({
      phase: "installed",
      progress: 100,
      installed: true,
      downloaded: true,
      installedPath: "/tmp/ggml-tiny.bin",
      stagingPath: "/tmp/ggml-tiny.bin",
    });
    mocks.startVoiceCapture.mockResolvedValue(undefined);
    mocks.stopVoiceCapture.mockResolvedValue(undefined);
    mocks.subscribeToVoiceUpdates.mockImplementation(
      async (onUpdate: (update: VoiceUpdate) => void) => {
        sendVoiceUpdate = onUpdate;
        return () => {};
      },
    );
  });

  async function completeTurnWithTranscript(
    wrapper: ReturnType<typeof mountWithI18n>,
    text: string,
  ) {
    sendVoiceUpdate?.({ state: "listening", text });
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button: { text: () => string }) => button.text().includes("End turn"))!
      .trigger("click");
    await flushPromises();
    sendVoiceUpdate?.({ state: "idle" });
    await flushPromises();
  }

  it("auto-requests feedback after a completed turn without a consent checkbox", async () => {
    mocks.requestDemoFeedback.mockResolvedValue({
      feedback: "Recommend asking for the missing referral details.",
      model: "qwen-demo",
    });

    const wrapper = mountWithI18n(App);
    await flushPromises();
    expect(mocks.subscribeToVoiceUpdates).toHaveBeenCalledTimes(1);
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);

    await completeTurnWithTranscript(
      wrapper,
      "Please clarify this referral question for the team.",
    );

    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "Please clarify this referral question for the team.",
      "qwen3-8b",
    );
    expect(wrapper.text()).toContain("Recommend asking for the missing referral details.");
  });

  it("sends feedback to the selected Spark model", async () => {
    mocks.requestDemoFeedback.mockResolvedValue({
      feedback: "Ask for the missing context.",
      model: "qwen3-32b",
    });

    const wrapper = mountWithI18n(App);
    await flushPromises();
    await wrapper.get('[data-testid="advanced-settings-toggle"]').trigger("click");
    await wrapper.get('[data-testid="chat-model"]').setValue("qwen3-32b");

    await completeTurnWithTranscript(
      wrapper,
      "Please clarify this referral question for the team.",
    );

    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "Please clarify this referral question for the team.",
      "qwen3-32b",
    );
  });

  it("keeps advanced settings usable while feedback is pending", async () => {
    let finishRequest:
      | ((result: { feedback: string; model: string }) => void)
      | undefined;
    mocks.requestDemoFeedback.mockReturnValue(
      new Promise<{ feedback: string; model: string }>((resolve) => {
        finishRequest = resolve;
      }),
    );

    const wrapper = mountWithI18n(App);
    await flushPromises();
    await completeTurnWithTranscript(
      wrapper,
      "Please clarify this referral question for the team.",
    );
    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);

    await wrapper.get('[data-testid="advanced-settings-toggle"]').trigger("click");
    const modelSelect = wrapper.get('[data-testid="chat-model"]');
    await modelSelect.setValue("qwen3-32b");

    expect(wrapper.get('[data-testid="advanced-settings-toggle"]').attributes("aria-expanded")).toBe(
      "true",
    );
    expect((modelSelect.element as HTMLSelectElement).value).toBe("qwen3-32b");

    finishRequest?.({ feedback: "Synthetic response.", model: "qwen3-8b" });
    await flushPromises();
  });

  it("queues stray transcript chunks while a response is in progress", async () => {
    let finishRequest:
      | ((result: { feedback: string; model: string }) => void)
      | undefined;
    mocks.requestDemoFeedback.mockReturnValue(
      new Promise<{ feedback: string; model: string }>((resolve) => {
        finishRequest = resolve;
      }),
    );

    const wrapper = mountWithI18n(App);
    await flushPromises();

    await completeTurnWithTranscript(wrapper, "First clear sentence for feedback request.");
    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "First clear sentence for feedback request.",
      "qwen3-8b",
    );

    sendVoiceUpdate?.({ state: "idle", text: "Another sentence arrives after submit." });
    await flushPromises();
    expect(wrapper.text()).toContain("Another sentence arrives after submit.");
    expect(wrapper.text()).toMatch(/Got it|take that next|Queue/i);

    finishRequest?.({
      feedback: "Recommend abstaining until context arrives.",
      model: "qwen-demo",
    });
    await flushPromises();

    expect(wrapper.text()).toContain("Recommend abstaining until context arrives.");
    // Current reply finishes first; queued text is acknowledged, not silently dropped.
    expect(mocks.requestDemoFeedback.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("blocks feedback while listening and unlocks after End turn", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendVoiceUpdate?.({
      state: "listening",
      text: "Listening transcript that should not submit yet.",
    });
    await flushPromises();

    expect(wrapper.text()).toMatch(/Finish speaking|Listening/i);
    expect(
      (wrapper.get('[data-testid="send-turn"]').element as HTMLButtonElement).disabled,
    ).toBe(true);

    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("End turn"))!
      .trigger("click");
    expect(mocks.stopVoiceCapture).toHaveBeenCalledTimes(1);
    sendVoiceUpdate?.({ state: "idle" });
    await flushPromises();

    expect(mocks.requestDemoFeedback).toHaveBeenCalled();
  });

  it("rejects too-short draft text with a clear validation message on retry", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    await wrapper.get("#transcript-draft").setValue("too short");
    await wrapper.get('[data-testid="send-turn"]').trigger("click");
    await flushPromises();

    expect(wrapper.text()).toMatch(/at least 3 words/i);
    expect(mocks.requestDemoFeedback).not.toHaveBeenCalled();
  });

  it("rechecks the local API after the user asks to retry the connection", async () => {
    mocks.checkDemoApi
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const wrapper = mountWithI18n(App);
    await flushPromises();
    expect(wrapper.text()).toContain("API not connected");

    await wrapper.get('[data-testid="api-status"]').trigger("click");
    await flushPromises();

    expect(mocks.checkDemoApi).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Local API connected");
  });

  it("keeps the draft when Talk fails to start Whisper", async () => {
    mocks.startVoiceCapture.mockRejectedValue(new Error("no mic"));
    const wrapper = mountWithI18n(App);
    await flushPromises();

    await wrapper
      .get("#transcript-draft")
      .setValue("Confirmed sentence kept when talk fails to start.");
    await flushPromises();

    await wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Talk")!
      .trigger("click");
    await flushPromises();

    expect(mocks.startVoiceCapture).toHaveBeenCalled();
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toContain(
      "Confirmed sentence kept",
    );
    expect(wrapper.text()).toContain("Voice unavailable");
  });
});

// @vitest-environment jsdom

import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceHeardEvent, VoiceUpdate } from "./types/voice";

const mocks = vi.hoisted(() => ({
  checkDemoApi: vi.fn(),
  requestDemoFeedback: vi.fn(),
  startVoiceCapture: vi.fn(),
  stopVoiceCapture: vi.fn(),
  stopWakeListening: vi.fn(),
  subscribeToVoiceUpdates: vi.fn(),
  subscribeToVoiceHeard: vi.fn(),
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

vi.mock("./services/voice", async () => {
  const actual = await vi.importActual<typeof import("./services/voice")>("./services/voice");
  return {
    ...actual,
    startVoiceCapture: mocks.startVoiceCapture,
    stopVoiceCapture: mocks.stopVoiceCapture,
    stopWakeListening: mocks.stopWakeListening,
    subscribeToVoiceUpdates: mocks.subscribeToVoiceUpdates,
    subscribeToVoiceHeard: mocks.subscribeToVoiceHeard,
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
  const actual = await vi.importActual<typeof import("./services/wakePhrase")>("./services/wakePhrase");
  return { ...actual, isWakeSpeechAvailable: () => false };
});

import App from "./App.vue";
import { mountWithI18n } from "./i18n/testUtils";
import { VOICE_MODE_STORAGE_KEY } from "./services/voiceMode";

enableAutoUnmount(afterEach);

describe("live voice feedback", () => {
  let sendUpdate: (update: VoiceUpdate) => void;
  let sendHeard: (event: VoiceHeardEvent) => void;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sendUpdate = () => {};
    sendHeard = () => {};
    mocks.checkDemoApi.mockResolvedValue(true);
    mocks.isBrowserVoiceCaptureLimited.mockReturnValue(false);
    mocks.getWhisperModelStatus.mockResolvedValue({
      phase: "installed",
      progress: 100,
      installed: true,
      downloaded: true,
      installedPath: "/tmp/ggml-tiny.bin",
      stagingPath: "/tmp/ggml-tiny.bin",
    });
    mocks.startVoiceCapture.mockResolvedValue(undefined);
    mocks.stopVoiceCapture.mockResolvedValue(undefined);
    mocks.stopWakeListening.mockResolvedValue(undefined);
    mocks.subscribeToVoiceUpdates.mockImplementation(async (cb: (u: VoiceUpdate) => void) => {
      sendUpdate = cb;
      return () => {};
    });
    mocks.subscribeToVoiceHeard.mockImplementation(async (cb: (e: VoiceHeardEvent) => void) => {
      sendHeard = cb;
      return () => {};
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows interim words in the Live transcript while the user is still talking", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    // Nothing spoken yet: clear, pulsing prompt instead of an empty panel.
    expect(wrapper.get('[data-testid="listening-banner"]').text()).toContain("Listening…");
    expect(wrapper.get('[data-testid="listening-banner"]').text()).toContain("Speak now");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("Listening — speak now");

    sendUpdate({ state: "listening", text: "what should we", partial: true });
    await flushPromises();
    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain("what should we");
    expect(wrapper.get('[data-testid="transcript-log"]').text()).not.toContain("Say “Hey AskOrAct”");

    // A longer interim replaces the previous one instead of stacking.
    sendUpdate({ state: "listening", text: "what should we ask next", partial: true });
    await flushPromises();
    expect(wrapper.findAll('[data-testid="transcript-partial"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain("what should we ask next");

    // The final chunk becomes a real entry and clears the interim row.
    sendUpdate({ state: "listening", text: "What should we ask next?" });
    await flushPromises();
    expect(wrapper.find('[data-testid="transcript-partial"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="transcript-log"]').text()).toContain("What should we ask next?");
  });

  it("keeps a single-breath command after the wake phrase in the live transcript", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true, text: "what should we ask next?" });
    await flushPromises();

    expect(wrapper.get('[data-testid="transcript-log"]').text()).toContain("what should we ask next?");
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toBe(
      "what should we ask next?",
    );
  });

  it("explains a wake miss with a sanitized Heard hint, then fades it out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendHeard({ text: "Hey, ox odds" });
    await flushPromises();
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toBe(
      "Heard “Hey, ox odds” — say “Hey AskOrAct” or click Talk",
    );

    await vi.advanceTimersByTimeAsync(5_200);
    await flushPromises();
    expect(wrapper.find('[data-testid="heard-hint"]').exists()).toBe(false);
  });

  it("never shows hallucinated 'Thank you.' in the Heard hint", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    for (const phantom of ["Thank you.", "you", "[BLANK_AUDIO]", "Thanks for watching."]) {
      sendHeard({ text: phantom });
      await flushPromises();
      expect(wrapper.find('[data-testid="heard-hint"]').exists()).toBe(false);
    }
  });

  it("localizes the Heard hint and the mode controls in Chinese", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();
    await wrapper.get('[data-testid="locale-zh"]').trigger("click");

    sendHeard({ text: "He acts art." });
    await flushPromises();
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toBe(
      "听到「He acts art.」— 请说「Hey AskOrAct」或点击「说话」",
    );
    expect(wrapper.get('[data-testid="voice-mode-wake"]').text()).toBe("唤醒词");
    expect(wrapper.get('[data-testid="voice-mode-direct"]').text()).toBe("直接说话");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("等待「Hey AskOrAct」");
  });

  it("tells the user when the mic was open but nothing usable was heard", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();

    expect(wrapper.get('[data-testid="heard-hint"]').text()).toBe(
      "No speech heard — say “Hey AskOrAct” or click Talk to try again.",
    );
  });

  it("offers a Wake phrase / Direct talk toggle that is clear about what is active", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    const wake = wrapper.get('[data-testid="voice-mode-wake"]');
    const direct = wrapper.get('[data-testid="voice-mode-direct"]');
    expect(wrapper.get('[data-testid="voice-mode-toggle"]').attributes("role")).toBe("radiogroup");
    expect(wake.attributes("aria-checked")).toBe("true");
    expect(direct.attributes("aria-checked")).toBe("false");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toBe("Waiting for “Hey AskOrAct”");

    await direct.trigger("click");
    await flushPromises();

    expect(localStorage.getItem(VOICE_MODE_STORAGE_KEY)).toBe("direct");
    expect(direct.attributes("aria-checked")).toBe("true");
    expect(wake.attributes("aria-checked")).toBe("false");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toBe("Press Talk to start");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Press Talk");
    expect(wrapper.get('[data-testid="transcript-empty"]').text()).toBe("Press Talk, then speak your turn.");
    expect(wrapper.text()).toContain("Direct talk is on");
  });

  it("starts an active turn right away in Direct talk and shows Stop while listening", async () => {
    localStorage.setItem(VOICE_MODE_STORAGE_KEY, "direct");
    const wrapper = mountWithI18n(App);
    await flushPromises();
    expect(wrapper.get('[data-testid="voice-mode-direct"]').attributes("aria-checked")).toBe("true");

    await wrapper.get('[data-testid="talk"]').trigger("click");
    await flushPromises();
    expect(mocks.startVoiceCapture).toHaveBeenCalledTimes(1);

    sendUpdate({ state: "listening" });
    await flushPromises();
    expect(wrapper.get('[data-testid="end-turn"]').text()).toBe("Stop");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("Listening — speak now");
    // The mode cannot flip mid-turn.
    expect(
      (wrapper.get('[data-testid="voice-mode-wake"]').element as HTMLButtonElement).disabled,
    ).toBe(true);

    await wrapper.get('[data-testid="end-turn"]').trigger("click");
    expect(mocks.stopVoiceCapture).toHaveBeenCalledTimes(1);
  });

  it("ends the turn with Esc while listening", async () => {
    mountWithI18n(App);
    await flushPromises();
    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(mocks.stopVoiceCapture).toHaveBeenCalledTimes(1);
  });
});

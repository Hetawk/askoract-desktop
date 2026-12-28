// @vitest-environment jsdom

import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceHeardEvent, VoiceUpdate } from "./types/voice";

const mocks = vi.hoisted(() => ({
  checkDemoApi: vi.fn(),
  requestDemoFeedback: vi.fn(),
  startVoiceCapture: vi.fn(),
  stopVoiceCapture: vi.fn(),
  startWakeListening: vi.fn(),
  stopWakeListening: vi.fn(),
  setWakePaused: vi.fn(),
  subscribeToVoiceUpdates: vi.fn(),
  subscribeToVoiceHeard: vi.fn(),
  subscribeToVoiceLevels: vi.fn(),
  getAudioDiagnostics: vi.fn(),
  setSpeechInputPreferences: vi.fn(),
  getSparkVoiceModels: vi.fn(),
  synthesizeSparkSpeech: vi.fn(),
  getWhisperModelStatus: vi.fn(),
  downloadWhisperModel: vi.fn(),
  installWhisperModel: vi.fn(),
  cancelWhisperModelDownload: vi.fn(),
  isBrowserVoiceCaptureLimited: vi.fn(),
  isTauri: vi.fn(() => false),
}));

vi.mock("@tauri-apps/api/core", async () => {
  const actual = await vi.importActual<typeof import("@tauri-apps/api/core")>(
    "@tauri-apps/api/core",
  );
  return {
    ...actual,
    isTauri: () => mocks.isTauri(),
  };
});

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
  const actual = await vi.importActual<typeof import("./services/voice")>("./services/voice");
  return {
    ...actual,
    startVoiceCapture: mocks.startVoiceCapture,
    stopVoiceCapture: mocks.stopVoiceCapture,
    startWakeListening: mocks.startWakeListening,
    stopWakeListening: mocks.stopWakeListening,
    setWakePaused: mocks.setWakePaused,
    setSpeechInputPreferences: mocks.setSpeechInputPreferences,
    subscribeToVoiceUpdates: mocks.subscribeToVoiceUpdates,
    subscribeToVoiceHeard: mocks.subscribeToVoiceHeard,
    subscribeToVoiceLevels: mocks.subscribeToVoiceLevels,
    getAudioDiagnostics: mocks.getAudioDiagnostics,
  };
});

vi.mock("./services/updates", () => ({
  checkForDesktopUpdate: vi.fn(async () => null),
  downloadDesktopUpdate: vi.fn(),
  relaunchDesktopApp: vi.fn(),
  installDesktopUpdate: vi.fn(),
}));

vi.mock("./services/sparkVoice", () => ({
  getSparkVoiceModels: mocks.getSparkVoiceModels,
  synthesizeSparkSpeech: mocks.synthesizeSparkSpeech,
}));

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
import TranscriptPanel from "./components/TranscriptPanel.vue";
import { mountWithI18n } from "./i18n/testUtils";
enableAutoUnmount(afterEach);

describe("live voice feedback", () => {
  let sendUpdate: (update: VoiceUpdate) => void;
  let sendHeard: (event: VoiceHeardEvent) => void;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sendUpdate = () => {};
    sendHeard = () => {};
    mocks.isTauri.mockReturnValue(false);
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
    mocks.startWakeListening.mockResolvedValue(undefined);
    mocks.stopWakeListening.mockResolvedValue(undefined);
    mocks.setWakePaused.mockResolvedValue(undefined);
    mocks.setSpeechInputPreferences.mockResolvedValue(undefined);
    mocks.getSparkVoiceModels.mockResolvedValue({
      speechToText: "whisper-base",
      textToSpeech: "kokoro-82m",
      voices: [{ id: "af_heart", language: "American English" }],
    });
    mocks.synthesizeSparkSpeech.mockRejectedValue(new Error("synthetic service failure"));
    mocks.getAudioDiagnostics.mockResolvedValue(null);
    mocks.subscribeToVoiceUpdates.mockImplementation(async (cb: (u: VoiceUpdate) => void) => {
      sendUpdate = cb;
      return () => {};
    });
    mocks.subscribeToVoiceHeard.mockImplementation(async (cb: (e: VoiceHeardEvent) => void) => {
      sendHeard = cb;
      return () => {};
    });
    mocks.subscribeToVoiceLevels.mockImplementation(async () => () => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows interim words in the Live transcript while the user is still talking", async () => {
    mocks.isTauri.mockReturnValue(true);
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    // Native wake clears any TTS/feedback pause so partials are not discarded.
    expect(mocks.setWakePaused).toHaveBeenCalledWith(false);
    // Nothing spoken yet: clear, pulsing prompt instead of an empty panel.
    expect(wrapper.get('[data-testid="listening-banner"]').text()).toContain("Listening…");
    expect(wrapper.get('[data-testid="listening-banner"]').text()).toContain("Speak now");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("Listening — speak now");

    sendUpdate({ state: "listening", text: "what should we", partial: true });
    await flushPromises();
    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain("what should we");
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toBe(
      "what should we",
    );
    expect(wrapper.get('[data-testid="transcript-log"]').text()).not.toContain("Say “Hey Acuract”");

    // A longer interim replaces the previous one instead of stacking.
    sendUpdate({ state: "listening", text: "what should we ask next", partial: true });
    await flushPromises();
    expect(wrapper.findAll('[data-testid="transcript-partial"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain("what should we ask next");
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toBe(
      "what should we ask next",
    );

    // The final chunk becomes a real entry and clears the interim row.
    sendUpdate({ state: "listening", text: "What should we ask next?" });
    await flushPromises();
    expect(wrapper.find('[data-testid="transcript-partial"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="transcript-log"]').text()).toContain("What should we ask next?");
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toBe(
      "What should we ask next?",
    );
  });

  it("force-unpauses native wake before Talk so live capture is not frozen", async () => {
    mocks.isTauri.mockReturnValue(true);
    const wrapper = mountWithI18n(App);
    await flushPromises();
    mocks.setWakePaused.mockClear();
    mocks.startVoiceCapture.mockClear();

    await wrapper.get('[data-testid="talk"]').trigger("click");
    await flushPromises();

    expect(mocks.setWakePaused).toHaveBeenCalledWith(false);
    expect(mocks.startVoiceCapture).toHaveBeenCalledTimes(1);
    const pauseOrder = mocks.setWakePaused.mock.invocationCallOrder[0];
    const captureOrder = mocks.startVoiceCapture.mock.invocationCallOrder[0];
    expect(pauseOrder).toBeLessThan(captureOrder);
  });

  it("keeps streaming partials through brief transcribing state flaps", async () => {
    mocks.isTauri.mockReturnValue(true);
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    sendUpdate({ state: "listening", text: "blood pressure is" });
    await flushPromises();
    // Chunk finalize can briefly report transcribing while the next interim arrives.
    sendUpdate({ state: "transcribing", text: "blood pressure is one forty", partial: true });
    await flushPromises();

    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain(
      "blood pressure is one forty",
    );
    expect((wrapper.get("#transcript-draft").element as HTMLTextAreaElement).value).toContain(
      "blood pressure is one forty",
    );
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

    sendHeard({ text: "Hey accurate" });
    await flushPromises();
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toBe(
      "Heard “Hey accurate” — say “Hey Acuract” or click Talk",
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

  it("localizes the Heard hint and wake status in Chinese", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();
    await wrapper.get('[data-testid="locale-zh"]').trigger("click");

    sendHeard({ text: "Hey a cure act." });
    await flushPromises();
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toBe(
      "听到「Hey a cure act.」— 请说「Hey Acuract」或点击「说话」",
    );
    expect(wrapper.find('[data-testid="voice-mode-toggle"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="voice-wake-hint"]').text()).toContain("Hey Acuract");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("等待「Hey Acuract」");
  });

  it("tells the user when the mic was open but nothing usable was heard", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();

    expect(wrapper.get('[data-testid="heard-hint"]').text()).toContain(
      "I didn’t catch that",
    );
  });

  it("uses a single wake-phrase experience with Talk as accessible fallback", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    expect(wrapper.find('[data-testid="voice-mode-toggle"]').exists()).toBe(false);
    expect(wrapper.find('#feedback-tab').exists()).toBe(false);
    expect(wrapper.find('#review-tab').exists()).toBe(false);
    expect(wrapper.find('#workflow-tab').exists()).toBe(false);
    expect(wrapper.find('[data-testid="nav-help"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toBe("Waiting for “Hey Acuract”");
    expect(wrapper.get('[data-testid="voice-wake-hint"]').text()).toContain("Talk");

    await wrapper.get('[data-testid="talk"]').trigger("click");
    await flushPromises();
    expect(mocks.startVoiceCapture).toHaveBeenCalledTimes(1);

    sendUpdate({ state: "listening" });
    await flushPromises();
    expect(wrapper.get('[data-testid="end-turn"]').text()).toBe("End turn");
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("Listening — speak now");

    await wrapper.get('[data-testid="end-turn"]').trigger("click");
    expect(mocks.stopVoiceCapture).toHaveBeenCalledTimes(1);
  });

  it("opens Contact with support email and phone links", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    await wrapper.get('[data-testid="contact-button"]').trigger("click");
    await flushPromises();
    const email = wrapper.get('[data-testid="contact-email"]');
    const phone = wrapper.get('[data-testid="contact-phone"]');
    expect(email.text()).toBe("enoch.dongbo@ekddigital.com");
    expect(email.attributes("href")).toBe("mailto:enoch.dongbo@ekddigital.com");
    expect(phone.text()).toBe("+8618506832159");
    expect(phone.attributes("href")).toBe("tel:+8618506832159");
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

  it("does not re-submit the previous draft when an empty wake turn ends", async () => {
    mocks.requestDemoFeedback.mockResolvedValue({
      feedback: "Escalate to the bedside clinician.",
      model: "qwen3.8-max",
    });
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true, text: "What is happening now?" });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();
    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);
    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "What is happening now?",
      "qwen3-8b",
    );

    // Spurious empty re-wake must not POST the old draft again.
    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();
    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toContain("I didn’t catch that");
  });

  it("keeps the mic open after bare wake instead of ending on mid-turn silence", async () => {
    vi.useFakeTimers();
    mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true });
    await flushPromises();
    expect(mocks.stopVoiceCapture).not.toHaveBeenCalled();

    // Mid-turn silence is 2.8s; bare wake must wait for Rust idle (~22s), not UI silence.
    await vi.advanceTimersByTimeAsync(5_000);
    await flushPromises();
    expect(mocks.stopVoiceCapture).not.toHaveBeenCalled();

    vi.useRealTimers();
  });
});

describe("multi-turn follow-up listening", () => {
  let sendUpdate: (update: VoiceUpdate) => void;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sendUpdate = () => {};
    mocks.isTauri.mockReturnValue(true);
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
    mocks.startWakeListening.mockResolvedValue(undefined);
    mocks.stopWakeListening.mockResolvedValue(undefined);
    mocks.setWakePaused.mockResolvedValue(undefined);
    mocks.getAudioDiagnostics.mockResolvedValue({
      micAvailable: true,
      micDeviceName: "Test Mic",
      micError: null,
      modelInstalled: true,
      modelFilename: "ggml-tiny.bin",
      wakeEngine: "local-whisper",
      wakeState: "listening",
      lastError: null,
    });
    mocks.requestDemoFeedback.mockResolvedValue({
      feedback: "First reply.",
      model: "qwen3.8-max",
    });
    mocks.subscribeToVoiceUpdates.mockImplementation(async (cb: (u: VoiceUpdate) => void) => {
      sendUpdate = cb;
      return () => {};
    });
    mocks.subscribeToVoiceHeard.mockImplementation(async () => () => {});
    mocks.subscribeToVoiceLevels.mockImplementation(async () => () => {});
  });

  it("arms follow-up listening after a reply and sends a second turn without wake", async () => {
    localStorage.setItem("askoract.desktop.autoSpeak", "0");
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true, text: "What is happening now?" });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();
    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);
    // Follow-up opens a fresh capture window (Talk-like) after the reply.
    expect(mocks.startVoiceCapture).toHaveBeenCalled();
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("follow-up");

    mocks.requestDemoFeedback.mockResolvedValue({
      feedback: "Second reply.",
      model: "qwen3.8-max",
    });
    sendUpdate({ state: "listening" });
    await flushPromises();
    sendUpdate({ state: "listening", text: "And what about blood pressure?", partial: true });
    await flushPromises();
    expect(wrapper.get('[data-testid="transcript-partial"]').text()).toContain(
      "And what about blood pressure?",
    );
    sendUpdate({ state: "listening", text: "And what about blood pressure?" });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();

    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(2);
    expect(mocks.requestDemoFeedback).toHaveBeenLastCalledWith(
      "And what about blood pressure?",
      "qwen3-8b",
    );
    expect(wrapper.get('[data-testid="transcript-history"]').text()).toContain(
      "What is happening now?",
    );
    expect(wrapper.get('[data-testid="transcript-history"]').text()).toContain("First reply.");
  });

  it("defers follow-up until auto-speak finishes so TTS does not burn the idle window", async () => {
    localStorage.setItem("askoract.desktop.autoSpeak", "1");
    // This case is about the system voice; "auto" would pick Kokoro here.
    localStorage.setItem("askoract.desktop.speechOutputEngine", "system");
    const spoken: Array<{ onend: ((ev: Event) => void) | null }> = [];
    class FakeUtterance {
      text: string;
      lang = "";
      onstart: ((ev: Event) => void) | null = null;
      onend: ((ev: Event) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const speak = vi.fn((utterance: FakeUtterance) => {
      spoken.push(utterance);
      utterance.onstart?.(new Event("start"));
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      value: FakeUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        speak,
        cancel: vi.fn(),
        speaking: false,
        pending: false,
        paused: false,
        getVoices: () => [],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      },
    });

    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true, text: "What is happening now?" });
    await flushPromises();
    mocks.startVoiceCapture.mockClear();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();

    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalled();
    // Follow-up must wait until the spoken reply ends.
    expect(mocks.startVoiceCapture).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="agent-status"]').text()).toMatch(/Speaking|Thinking|Preparing/i);

    spoken[0]?.onend?.(new Event("end"));
    await flushPromises();
    expect(mocks.startVoiceCapture).toHaveBeenCalled();
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("follow-up");
  });

  it("returns to wake-wait when follow-up ends with silence", async () => {
    localStorage.setItem("askoract.desktop.autoSpeak", "0");
    const wrapper = mountWithI18n(App);
    await flushPromises();

    sendUpdate({ state: "listening", wakeTriggered: true, text: "What is happening now?" });
    await flushPromises();
    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();
    const feedbackCalls = mocks.requestDemoFeedback.mock.calls.length;

    sendUpdate({ state: "listening" });
    await flushPromises();
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toContain("follow-up");

    sendUpdate({ state: "idle", turnEnded: true });
    await flushPromises();

    expect(mocks.requestDemoFeedback.mock.calls.length).toBe(feedbackCalls);
    expect(wrapper.get('[data-testid="voice-state-line"]').text()).toBe(
      "Waiting for “Hey Acuract”",
    );
    expect(wrapper.get('[data-testid="heard-hint"]').text()).toContain(
      "Back to waiting for “Hey Acuract”",
    );
  });

  it("routes selected speech recognition and speech output to the connected Spark models", async () => {
    const playedAudio: Array<{
      onended: ((event: Event) => void) | null;
      onplay: ((event: Event) => void) | null;
      pause: ReturnType<typeof vi.fn>;
      play: ReturnType<typeof vi.fn>;
      currentTime: number;
    }> = [];
    class FakeAudio {
      currentTime = 0;
      onplay: ((event: Event) => void) | null = null;
      onended: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      pause = vi.fn();
      play = vi.fn(async () => this.onplay?.(new Event("play")));
      constructor() {
        playedAudio.push(this);
      }
    }

    vi.stubGlobal("Audio", FakeAudio);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:kokoro-test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    mocks.synthesizeSparkSpeech.mockResolvedValue(Uint8Array.from([82, 73, 70, 70]));
    mocks.isTauri.mockReturnValue(true);
    const wrapper = mountWithI18n(App);
    await flushPromises();
    await wrapper.get('[data-testid="advanced-settings-toggle"]').trigger("click");

    const speechInput = wrapper.get<HTMLSelectElement>(
      '[data-testid="speech-input-model"]',
    );
    expect(speechInput.element.options[1]?.disabled).toBe(false);
    await speechInput.setValue("whisper-base-spark");
    await flushPromises();
    expect(mocks.setSpeechInputPreferences).toHaveBeenLastCalledWith(
      "whisper-base-spark",
      "en",
    );

    await wrapper.get('[data-testid="talk"]').trigger("click");
    await flushPromises();
    expect(mocks.startVoiceCapture).toHaveBeenCalledWith(
      "whisper-base-spark",
      "en",
    );

    await wrapper.get('[data-testid="speech-output-engine"]').setValue("kokoro-spark");
    wrapper.findComponent(TranscriptPanel).vm.$emit("speak", "Synthetic reply");
    await flushPromises();
    expect(mocks.synthesizeSparkSpeech).toHaveBeenCalledWith(
      "Synthetic reply",
      "af_heart",
    );
    expect(playedAudio).toHaveLength(1);
    expect(playedAudio[0]?.play).toHaveBeenCalledOnce();
    playedAudio[0]?.onended?.(new Event("ended"));
  });
});

// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const whisperMocks = vi.hoisted(() => ({
  getWhisperModelStatus: vi.fn(),
  downloadWhisperModel: vi.fn(),
  installWhisperModel: vi.fn(),
  cancelWhisperModelDownload: vi.fn(),
  isBrowserVoiceCaptureLimited: vi.fn(),
}));

vi.mock("./services/whisperModel", () => ({
  getWhisperModelStatus: whisperMocks.getWhisperModelStatus,
  downloadWhisperModel: whisperMocks.downloadWhisperModel,
  installWhisperModel: whisperMocks.installWhisperModel,
  cancelWhisperModelDownload: whisperMocks.cancelWhisperModelDownload,
  isBrowserVoiceCaptureLimited: whisperMocks.isBrowserVoiceCaptureLimited,
}));

import App from "./App.vue";
import QwenFeedbackPanel from "./components/QwenFeedbackPanel.vue";
import ReviewPanels from "./components/ReviewPanels.vue";
import TopBar from "./components/TopBar.vue";
import TranscriptPanel from "./components/TranscriptPanel.vue";
import VoicePanel from "./components/VoicePanel.vue";
import WorkflowSidebar from "./components/WorkflowSidebar.vue";
import { mountWithI18n } from "./i18n/testUtils";

describe("AskOrAct conversation workstation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    whisperMocks.isBrowserVoiceCaptureLimited.mockReturnValue(true);
    whisperMocks.getWhisperModelStatus.mockResolvedValue({
      phase: "missing",
      progress: null,
      installed: false,
      downloaded: false,
      installedPath: "",
      stagingPath: "models/ggml-tiny.bin",
    });
  });

  it("uses a compact header with wake-first transcript focus and circular camera", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    expect(wrapper.text()).toContain("AskOrAct");
    expect(wrapper.text()).toContain("Desktop");
    expect(wrapper.text()).toContain("Hey Acuract");
    expect(wrapper.text()).toContain("Live transcript");
    expect(wrapper.text()).toContain("Install model");
    expect(wrapper.text()).toContain("Download model");
    expect(wrapper.text()).toContain("Turn camera on");
    expect(wrapper.text()).toContain("Help");
    expect(wrapper.text()).toMatch(/recommend-only|does not diagnose/i);
    expect(wrapper.find('aside[aria-label="Conversation controls and tools"]').exists()).toBe(true);
    expect(wrapper.find("div.h-dvh.overflow-hidden").exists()).toBe(true);
    expect(wrapper.find("header").classes()).toContain("min-h-11");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toMatch(/Unavailable|Thinking/);
    expect(wrapper.get('[role="log"] p').classes()).toContain("sm:text-lg");
    expect(wrapper.text()).toMatch(/Checking local API|Local API connected|API not connected/);
    expect(wrapper.find("audio").exists()).toBe(false);
    expect(wrapper.find("input[type='file']").exists()).toBe(false);
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.find("main h1").exists()).toBe(false);
    expect(wrapper.find('[data-testid="language-switcher"]').exists()).toBe(true);

    expect(wrapper.find("#review-tab").exists()).toBe(false);
    expect(wrapper.find("#workflow-tab").exists()).toBe(false);
    expect(wrapper.find("#feedback-tab").exists()).toBe(false);
    expect(wrapper.get('[data-testid="contact-button"]').text()).toBe("Contact");
    // The guide now lives in Help; the conversation stays mounted behind it.
    await wrapper.get('[data-testid="nav-help"]').trigger("click");
    expect(wrapper.get('[data-testid="how-to-use"]').text()).toContain("How to use");
    expect(wrapper.find('[data-testid="app-main"]').exists()).toBe(true);
    await wrapper.get('[data-testid="how-to-use-toggle"]').trigger("click");
    expect(wrapper.get('[data-testid="how-to-use-body"]').text()).toContain("Hey Acuract");
  });

  it("switches visible chrome between English and Chinese at runtime", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    expect(wrapper.get('[data-testid="install-model"]').text()).toBe("Install model");
    expect(wrapper.get('[data-testid="download-model"]').text()).toBe("Download model");
    expect(wrapper.get('[data-testid="recommend-only-footer"]').text()).toMatch(/recommend-only/i);

    await wrapper.get('[data-testid="locale-zh"]').trigger("click");
    expect(wrapper.get('[data-testid="install-model"]').text()).toBe("安装模型");
    expect(wrapper.get('[data-testid="download-model"]').text()).toBe("下载模型");
    expect(wrapper.text()).toContain("实时转写");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toContain("不可用");
    expect(wrapper.get('[data-testid="recommend-only-footer"]').text()).toContain("仅建议");

    await wrapper.get('[data-testid="locale-en"]').trigger("click");
    expect(wrapper.get('[data-testid="install-model"]').text()).toBe("Install model");
    expect(wrapper.text()).toContain("Live transcript");
  });

  it("shows Install and Download when the Whisper model is missing", async () => {
    const wrapper = mountWithI18n(App);
    await flushPromises();

    expect(wrapper.get('[data-testid="install-model"]').text()).toBe("Install model");
    expect(wrapper.get('[data-testid="download-model"]').text()).toBe("Download model");
    expect(wrapper.text()).toContain("Voice unavailable");
    expect(wrapper.text()).toContain("Not downloaded");
    expect(wrapper.text()).toMatch(/prepare model files for the native desktop app/i);
  });

  it("shows the real reason when the model download fails, in English and Chinese", async () => {
    whisperMocks.downloadWhisperModel.mockResolvedValue({});
    whisperMocks.getWhisperModelStatus
      .mockResolvedValueOnce({
        phase: "missing",
        progress: null,
        installed: false,
        downloaded: false,
        installedPath: "",
        stagingPath: "models/ggml-tiny.bin",
      })
      .mockResolvedValue({
        phase: "error",
        progress: null,
        installed: false,
        downloaded: false,
        installedPath: "",
        stagingPath: "models/ggml-tiny.bin",
        error: "model_download_timeout",
        errorDetail: "huggingface.co",
      });
    const wrapper = mountWithI18n(App);
    await flushPromises();

    await wrapper.get('[data-testid="download-model"]').trigger("click");
    await flushPromises();

    const alert = wrapper
      .findAll('[role="alert"]')
      .map((node) => node.text())
      .join(" ");
    expect(alert).toContain("could not be downloaded");
    expect(alert).toContain("connection timed out");
    expect(alert).toContain("huggingface.co");
    expect(wrapper.get('[data-testid="model-status"]').text()).toContain("Error");
    expect(wrapper.get('[data-testid="install-model"]').text()).toBe("Retry install");
  });

  it("leaves the Error state after a retry succeeds", async () => {
    whisperMocks.installWhisperModel.mockResolvedValue({
      phase: "installed",
      progress: 100,
      installed: true,
      downloaded: true,
      installedPath: "appdata",
      stagingPath: "models/ggml-tiny.bin",
    });
    whisperMocks.downloadWhisperModel.mockResolvedValue({});
    whisperMocks.getWhisperModelStatus
      .mockResolvedValueOnce({
        phase: "error",
        progress: null,
        installed: false,
        downloaded: false,
        installedPath: "",
        stagingPath: "models/ggml-tiny.bin",
        error: "model_download_http",
        errorDetail: "503 huggingface.co",
      })
      .mockResolvedValue({
        phase: "installed",
        progress: 100,
        installed: true,
        downloaded: true,
        installedPath: "appdata",
        stagingPath: "models/ggml-tiny.bin",
      });
    const wrapper = mountWithI18n(App);
    await flushPromises();
    expect(wrapper.text()).toContain("503 huggingface.co");

    await wrapper.get('[data-testid="install-model"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="model-status"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="model-status"]').text()).toContain("Installed");
    expect(wrapper.text()).not.toContain("503 huggingface.co");
    expect(wrapper.get('[data-testid="browser-voice-note"]').text()).toMatch(
      /prepare model files for the native desktop app/i,
    );
  });

  it("shows a recapture recommendation when a camera quality cue asks for it", async () => {
    const wrapper = mountWithI18n(ReviewPanels, {
      props: {
        cameraQualityCue: {
          level: "blurry",
          score: 0.1,
          label: "Blurry / soft — consider recapture",
          suggestRecapture: true,
          capturedAt: 1,
          retention: "local_memory_only",
        },
      },
    });

    expect(wrapper.text()).toContain("Ask to recapture");
    expect(wrapper.text()).toContain("recommend-only");
    expect(wrapper.text()).toContain("Local camera still");
  });

  it("keeps the transcript empty until speech updates arrive", () => {
    const wrapper = mountWithI18n(TranscriptPanel, {
      props: { entries: [], state: "idle", wakePhrase: "Hey Acuract" },
    });

    expect(wrapper.text()).toContain("Say “Hey Acuract”");
    expect(wrapper.get('[role="log"]').text()).not.toContain("synthetic referral");
  });

  it("scrolls a new feedback response into view in the transcript panel", async () => {
    const wrapper = mountWithI18n(TranscriptPanel, {
      props: { entries: [], state: "idle" },
    });
    const log = wrapper.get('[role="log"]').element;
    Object.defineProperty(log, "scrollHeight", {
      configurable: true,
      value: 480,
    });
    Object.defineProperty(log, "scrollTop", {
      configurable: true,
      writable: true,
      value: 0,
    });

    await wrapper.setProps({ feedback: "Recommend asking for missing context." });
    await flushPromises();

    expect(log.scrollTop).toBe(480);
  });

  it("offers End turn while the microphone is active", async () => {
    const wrapper = mountWithI18n(VoicePanel, {
      props: {
        state: "listening",
        errorMessage: "",
        agentStatus: "listening",
        agentStatusLabel: "Listening…",
      },
    });

    const stopButton = wrapper.get('[data-testid="end-turn"]');
    expect(stopButton.text()).toBe("End turn");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Listening…");
    await stopButton.trigger("click");
    expect(wrapper.emitted("stop")).toHaveLength(1);
  });

  it("shows model download progress accessibly", () => {
    const wrapper = mountWithI18n(VoicePanel, {
      props: {
        state: "installing_model",
        errorMessage: "",
        modelProgress: 37,
        modelPhase: "downloading",
        agentStatus: "figuring_out",
        agentStatusLabel: "Thinking…",
      },
    });

    expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("37");
    expect(wrapper.text()).toContain("Downloading Whisper model");
    expect(wrapper.text()).toContain("37%");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Thinking…");
  });

  it("offers Install and Download controls when the model is missing", async () => {
    const wrapper = mountWithI18n(VoicePanel, {
      props: {
        state: "model_missing",
        errorMessage: "",
        agentStatus: "unavailable",
        agentStatusLabel: "Unavailable",
        modelInstalled: false,
        modelDownloaded: false,
        modelPhase: "missing",
        browserCaptureLimited: true,
      },
    });

    const install = wrapper.get('[data-testid="install-model"]');
    const download = wrapper.get('[data-testid="download-model"]');
    expect(install.text()).toBe("Install model");
    expect(download.text()).toBe("Download model");
    expect(wrapper.get('[data-testid="model-status"]').text()).toContain("Not downloaded");
    await install.trigger("click");
    await download.trigger("click");
    expect(wrapper.emitted("install")).toHaveLength(1);
    expect(wrapper.emitted("download")).toHaveLength(1);
  });

  it("keeps ready status as the wake prompt instead of a wake-listening flap", () => {
    const wrapper = mountWithI18n(VoicePanel, {
      props: {
        state: "idle",
        errorMessage: "",
        agentStatus: "ready",
        agentStatusLabel: "Say Hey Acuract",
        wakeSupported: true,
      },
    });

    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Say Hey Acuract");
    expect(wrapper.text()).not.toContain("Listening for wake phrase");
    expect(wrapper.text()).not.toContain("Wake listening paused");
  });

  it("renders a real mic-level meter and collapsible Troubleshooting surface", async () => {
    const wrapper = mountWithI18n(VoicePanel, {
      props: {
        state: "idle",
        errorMessage: "",
        agentStatus: "ready",
        agentStatusLabel: "Say Hey Acuract",
        nativeApp: true,
        micLevel: 42,
        speechActive: true,
        wakeEngine: "local-whisper",
        wakeState: "listening",
        modelInstalled: true,
        diagnostics: {
          micPermission: "granted",
          cameraPermission: "granted",
          activeMic: "USB 4K Mic",
          activeCamera: "USB 4K Camera",
          wakeEngine: "local-whisper",
          wakeState: "listening",
          lastError: "NotReadableError: Device in use",
        },
      },
    });

    const meter = wrapper.get('[data-testid="mic-level-meter"]');
    expect(meter.attributes("role")).toBe("meter");
    expect(meter.attributes("aria-valuenow")).toBe("42");

    expect(wrapper.get('[data-testid="troubleshooting-toggle"]').text()).toBe("Troubleshooting");
    expect(wrapper.text()).toContain("USB 4K Mic");
    expect(wrapper.text()).toContain("USB 4K Camera");
    expect(wrapper.text()).toContain("Local Whisper");
    expect(wrapper.text()).toContain("NotReadableError: Device in use");
  });

  it("stacks review cards so their content stays readable in the tools panel", () => {
    const wrapper = mountWithI18n(ReviewPanels);
    expect(wrapper.get("div.grid").classes()).toContain("grid-cols-1");
    expect(wrapper.get("div.grid").classes()).not.toContain("xl:grid-cols-2");
  });

  it("stacks workflow cards inside the narrow tools panel", () => {
    const wrapper = mountWithI18n(WorkflowSidebar);
    expect(wrapper.get("div.grid").classes()).toContain("grid-cols-1");
    expect(wrapper.get("div.grid").classes()).not.toContain("sm:grid-cols-2");
  });

  it("auto-mode response panel has retry without a consent checkbox", async () => {
    const wrapper = mountWithI18n(QwenFeedbackPanel, {
      props: {
        transcript: "Please summarize this referral question clearly.",
        loading: false,
        errorMessage: "",
        apiStatus: "connected",
        blockedReason: "",
      },
    });

    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.text()).toMatch(/automatically/i);
    const requestButton = wrapper.get("#request-feedback");
    expect(requestButton.text()).toContain("Retry response");
    expect((requestButton.element as HTMLButtonElement).disabled).toBe(false);
    await requestButton.trigger("click");
    expect(wrapper.emitted("request")).toHaveLength(1);
  });

  it("explains how to restore a disconnected feedback API", async () => {
    const wrapper = mountWithI18n(QwenFeedbackPanel, {
      props: {
        transcript: "Please summarize this referral question clearly.",
        loading: false,
        errorMessage: "",
        apiStatus: "disconnected",
      },
    });

    expect(wrapper.text()).toContain("Local API not connected");
    expect(wrapper.text()).toContain("./commands backend");
    expect((wrapper.get("#request-feedback").element as HTMLButtonElement).disabled).toBe(true);

    await wrapper.get('[aria-label="Retry local feedback API connection"]').trigger("click");
    expect(wrapper.emitted("checkConnection")).toHaveLength(1);
  });

  it("shows a clear local API connection state", () => {
    const wrapper = mountWithI18n(TopBar, { props: { apiStatus: "connected" } });
    expect(wrapper.text()).toContain("Local API connected");
  });

  it("allows editing the draft without a confirm-draft gate", async () => {
    const wrapper = mountWithI18n(TranscriptPanel, {
      props: {
        entries: [{ id: "1", text: "Original referral question needs clarity." }],
        state: "idle",
        turnPhase: "review",
        draftText: "Original referral question needs clarity.",
      },
    });

    await wrapper.get("#transcript-draft").setValue("Edited referral question needs clarity.");
    expect(wrapper.emitted("update:draftText")?.[0]?.[0]).toBe(
      "Edited referral question needs clarity.",
    );
    expect(wrapper.text()).not.toContain("Confirm draft");
  });
});

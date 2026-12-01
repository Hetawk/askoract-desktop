// @vitest-environment jsdom

import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import App from "./App.vue";
import QwenFeedbackPanel from "./components/QwenFeedbackPanel.vue";
import ReviewPanels from "./components/ReviewPanels.vue";
import TopBar from "./components/TopBar.vue";
import TranscriptPanel from "./components/TranscriptPanel.vue";
import VoicePanel from "./components/VoicePanel.vue";
import WorkflowSidebar from "./components/WorkflowSidebar.vue";

describe("AskOrAct conversation workstation", () => {
  it("uses a compact header with wake-first transcript focus and circular camera", async () => {
    const wrapper = mount(App);

    expect(wrapper.text()).toContain("AskOrAct");
    expect(wrapper.text()).toContain("Desktop");
    expect(wrapper.text()).toContain("Hey AskOrAct");
    expect(wrapper.text()).toContain("Live transcript");
    expect(wrapper.text()).toContain("Say Hey AskOrAct");
    expect(wrapper.text()).toContain("Talk");
    expect(wrapper.text()).toContain("Turn camera on");
    expect(wrapper.text()).toContain("AskOrAct feedback");
    expect(wrapper.text()).toMatch(/recommend-only|does not diagnose/i);
    expect(wrapper.find('aside[aria-label="Conversation controls and tools"]').exists()).toBe(true);
    expect(wrapper.find("div.h-dvh.overflow-hidden").exists()).toBe(true);
    expect(wrapper.find("header").classes()).toContain("h-11");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toMatch(/Say Hey AskOrAct|Thinking/);
    expect(wrapper.get('[role="log"] p').classes()).toContain("sm:text-lg");
    expect(wrapper.text()).toMatch(/Checking local API|Local API connected|API not connected/);
    expect(wrapper.find("audio").exists()).toBe(false);
    expect(wrapper.find("input[type='file']").exists()).toBe(false);
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    // No redundant instructional hero above the transcript.
    expect(wrapper.find("main h1").exists()).toBe(false);

    await wrapper.get("#review-tab").trigger("click");
    expect(wrapper.text()).toContain("Evidence & missing information");
    expect(wrapper.text()).toContain("Recommendation");

    await wrapper.get("#workflow-tab").trigger("click");
    expect(wrapper.text()).toContain("Workflow activity");
    expect(wrapper.text()).toContain("No robot connection is configured.");
  });

  it("explains that Whisper capture needs the desktop runtime when Talk fails", async () => {
    const wrapper = mount(App);
    const talkButton = wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Talk");
    if (!talkButton) {
      throw new Error("Talk button was not rendered.");
    }
    await talkButton.trigger("click");

    expect(wrapper.text()).toContain(
      "Local voice is available in the desktop app after the Whisper model is installed",
    );
    expect(wrapper.text()).toContain("Voice unavailable");
  });

  it("shows a recapture recommendation when a camera quality cue asks for it", async () => {
    const wrapper = mount(ReviewPanels, {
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
    const wrapper = mount(TranscriptPanel, {
      props: { entries: [], state: "idle", wakePhrase: "Hey AskOrAct" },
    });

    expect(wrapper.text()).toContain("Say “Hey AskOrAct”");
    expect(wrapper.get('[role="log"]').text()).not.toContain("synthetic referral");
  });

  it("scrolls a new feedback response into view in the transcript panel", async () => {
    const wrapper = mount(TranscriptPanel, {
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
    const wrapper = mount(VoicePanel, {
      props: {
        state: "listening",
        errorMessage: "",
        agentStatus: "listening",
        agentStatusLabel: "Listening…",
      },
    });

    const stopButton = wrapper.get("button");
    expect(stopButton.text()).toBe("End turn");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Listening…");
    await stopButton.trigger("click");
    expect(wrapper.emitted("stop")).toHaveLength(1);
  });

  it("shows model download progress accessibly", () => {
    const wrapper = mount(VoicePanel, {
      props: {
        state: "installing_model",
        errorMessage: "",
        modelProgress: 37,
        agentStatus: "thinking",
        agentStatusLabel: "Thinking…",
      },
    });

    expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("37");
    expect(wrapper.text()).toContain("Downloading Whisper model");
    expect(wrapper.text()).toContain("37%");
    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Thinking…");
  });

  it("keeps ready status as the wake prompt instead of a wake-listening flap", () => {
    const wrapper = mount(VoicePanel, {
      props: {
        state: "idle",
        errorMessage: "",
        agentStatus: "ready",
        agentStatusLabel: "Say Hey AskOrAct",
        wakeSupported: true,
      },
    });

    expect(wrapper.get('[data-testid="agent-status"]').text()).toBe("Say Hey AskOrAct");
    expect(wrapper.text()).not.toContain("Listening for wake phrase");
    expect(wrapper.text()).not.toContain("Wake listening paused");
  });

  it("stacks review cards so their content stays readable in the tools panel", () => {
    const wrapper = mount(ReviewPanels);
    expect(wrapper.get("div.grid").classes()).toContain("grid-cols-1");
    expect(wrapper.get("div.grid").classes()).not.toContain("xl:grid-cols-2");
  });

  it("stacks workflow cards inside the narrow tools panel", () => {
    const wrapper = mount(WorkflowSidebar);
    expect(wrapper.get("div.grid").classes()).toContain("grid-cols-1");
    expect(wrapper.get("div.grid").classes()).not.toContain("sm:grid-cols-2");
  });

  it("auto-mode response panel has retry without a consent checkbox", async () => {
    const wrapper = mount(QwenFeedbackPanel, {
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
    const wrapper = mount(QwenFeedbackPanel, {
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
    const wrapper = mount(TopBar, { props: { apiStatus: "connected" } });
    expect(wrapper.text()).toContain("Local API connected");
  });

  it("allows editing the draft without a confirm-draft gate", async () => {
    const wrapper = mount(TranscriptPanel, {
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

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

describe("AskOrAct recommendation review", () => {
  it("keeps the transcript prominent and opens secondary tools from the right panel", async () => {
    const wrapper = mount(App);

    expect(wrapper.get("h1").text()).toBe("Conversation");
    expect(wrapper.text()).toContain("DEMO-014");
    expect(wrapper.text()).toContain("Live transcript");
    expect(wrapper.text()).toContain("Whisper.cpp · local");
    expect(wrapper.text()).toContain("Qwen communication feedback");
    expect(wrapper.text()).toContain("Start listening");
    expect(wrapper.text()).toContain("Start camera");
    expect(wrapper.text()).toContain("Look-at preview");
    expect(wrapper.text()).toContain("Review draft before feedback");
    expect(wrapper.find('aside[aria-label="Conversation controls and tools"]').exists()).toBe(true);
    expect(wrapper.find("div.h-dvh.overflow-hidden").exists()).toBe(true);
    expect(wrapper.get('[role="log"] p').classes()).toContain("text-xl");
    expect(wrapper.text()).toMatch(/Checking local API|Local API connected|API not connected/);
    expect(wrapper.text()).toContain("Audio and camera frames stay on this device");
    expect(wrapper.find("audio").exists()).toBe(false);
    expect(wrapper.find("input[type='file']").exists()).toBe(false);

    await wrapper.get("#review-tab").trigger("click");
    expect(wrapper.text()).toContain("Evidence & missing information");
    expect(wrapper.text()).toContain("Synthetic recommendation");
    expect(wrapper.text()).toContain("Synthetic fixture");

    await wrapper.get("#workflow-tab").trigger("click");
    expect(wrapper.text()).toContain("Workflow activity");
    expect(wrapper.text()).toContain("No robot connection is configured.");
  });

  it("explains that live capture requires the desktop runtime", async () => {
    const wrapper = mount(App);
    const startButton = wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Start listening");
    if (!startButton) {
      throw new Error("Start listening button was not rendered.");
    }
    await startButton.trigger("click");

    expect(wrapper.text()).toContain(
      "Local voice is available in the desktop app after the Whisper model is installed",
    );
    expect(wrapper.text()).toContain("Voice session unavailable");
    expect(wrapper.text()).toContain("Voice unavailable for a new turn");
  });

  it("keeps reviewed drafts when Start listening fails", async () => {
    const wrapper = mount(App);
    await wrapper.get("#transcript-draft").setValue(
      "Synthetic demo sentence that already passed review.",
    );
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Confirm draft"))!
      .trigger("click");
    expect(wrapper.text()).toContain("Transcript draft confirmed");

    const startButton = wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Start listening");
    await startButton!.trigger("click");

    expect(wrapper.text()).toContain("Transcript draft confirmed");
    expect(
      (wrapper.get("#request-feedback").element as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("shows simulated recapture evidence when a camera quality cue asks for it", async () => {
    const wrapper = mount(ReviewPanels, {
      props: {
        cameraQualityCue: {
          level: "blurry",
          score: 0.1,
          label: "Local demo cue: blurry / soft — consider recapture",
          suggestRecapture: true,
          capturedAt: 1,
          retention: "local_memory_only",
        },
      },
    });

    expect(wrapper.text()).toContain("Ask to recapture (simulated)");
    expect(wrapper.text()).toContain("Simulated evidence");
    expect(wrapper.text()).toContain("Local camera still");
  });

  it("keeps the transcript empty until local speech updates arrive", () => {
    const wrapper = mount(TranscriptPanel, {
      props: { entries: [], state: "idle" },
    });

    expect(wrapper.text()).toContain("Start listening, speak a short synthetic demo turn");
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

    await wrapper.setProps({ feedback: "Synthetic response." });
    await flushPromises();

    expect(log.scrollTop).toBe(480);
  });

  it("offers an explicit stop-listening control while the microphone is active", async () => {
    const wrapper = mount(VoicePanel, {
      props: { state: "listening", errorMessage: "", turnPhase: "listening" },
    });

    const stopButton = wrapper.get("button");
    expect(stopButton.text()).toBe("Stop listening · end turn");
    await stopButton.trigger("click");
    expect(wrapper.emitted("stop")).toHaveLength(1);
  });

  it("shows actual model download progress accessibly", () => {
    const wrapper = mount(VoicePanel, {
      props: {
        state: "installing_model",
        errorMessage: "",
        modelProgress: 37,
      },
    });

    expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("37");
    expect(wrapper.text()).toContain("Downloading Whisper model · 37%");
    expect(wrapper.text()).toContain("checked before it becomes available");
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

  it("requires draft review plus non-sensitive confirmation before feedback", async () => {
    const wrapper = mount(QwenFeedbackPanel, {
      props: {
        transcript: "Synthetic demo sentence for feedback request.",
        loading: false,
        errorMessage: "",
        apiStatus: "connected",
        draftConfirmed: false,
        blockedReason: "Confirm you have reviewed and edited the transcript draft.",
      },
    });

    const requestButton = wrapper.get("#request-feedback");
    expect((requestButton.element as HTMLButtonElement).disabled).toBe(true);
    expect(wrapper.text()).toContain("Confirm you have reviewed");

    await wrapper.setProps({
      draftConfirmed: true,
      blockedReason: "",
    });
    await wrapper.get("input[type='checkbox']").setValue(true);
    expect((requestButton.element as HTMLButtonElement).disabled).toBe(false);
    await requestButton.trigger("click");
    expect(wrapper.emitted("request")).toHaveLength(1);

    await wrapper.setProps({ transcript: "Another synthetic sentence for the next turn." });
    expect((wrapper.get("input[type='checkbox']").element as HTMLInputElement).checked).toBe(false);
  });

  it("explains how to restore a disconnected feedback API", async () => {
    const wrapper = mount(QwenFeedbackPanel, {
      props: {
        transcript: "Synthetic demo sentence for feedback request.",
        loading: false,
        errorMessage: "",
        apiStatus: "disconnected",
        draftConfirmed: true,
      },
    });

    expect(wrapper.text()).toContain("Local feedback API not connected");
    expect(wrapper.text()).toContain(".\\commands-backend.ps1");
    expect(wrapper.text()).toContain("./commands-backend");
    expect((wrapper.get("#request-feedback").element as HTMLButtonElement).disabled).toBe(true);

    await wrapper.get('[aria-label="Retry local feedback API connection"]').trigger("click");
    expect(wrapper.emitted("checkConnection")).toHaveLength(1);
  });

  it("shows a clear local API connection state", () => {
    const wrapper = mount(TopBar, { props: { apiStatus: "connected" } });
    expect(wrapper.text()).toContain("Local API connected");
  });

  it("lets the clinician confirm an edited draft before feedback", async () => {
    const wrapper = mount(TranscriptPanel, {
      props: {
        entries: [{ id: "1", text: "Original synthetic demo sentence here." }],
        state: "idle",
        turnPhase: "review",
        draftText: "Original synthetic demo sentence here.",
      },
    });

    await wrapper.get("#transcript-draft").setValue("Edited synthetic demo sentence for review.");
    expect(wrapper.emitted("update:draftText")?.[0]?.[0]).toBe(
      "Edited synthetic demo sentence for review.",
    );

    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Confirm draft"))!
      .trigger("click");
    expect(wrapper.emitted("confirmDraft")).toHaveLength(1);
  });
});

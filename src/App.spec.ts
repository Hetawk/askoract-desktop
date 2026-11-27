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
    expect(wrapper.text()).toContain("Start push-to-talk");
    expect(wrapper.find('aside[aria-label="Conversation controls and tools"]').exists()).toBe(true);
    expect(wrapper.find("div.h-dvh.overflow-hidden").exists()).toBe(true);
    expect(wrapper.get('[role="log"] p').classes()).toContain("text-xl");
    expect(wrapper.text()).toMatch(/Checking local API|Local API connected|API not connected/);
    expect(wrapper.text()).toContain("Audio stays on this device");
    expect(wrapper.find("audio").exists()).toBe(false);
    expect(wrapper.find("input[type='file']").exists()).toBe(false);

    await wrapper.get("#review-tab").trigger("click");
    expect(wrapper.text()).toContain("Evidence & missing information");
    expect(wrapper.text()).toContain("Synthetic recommendation");

    await wrapper.get("#workflow-tab").trigger("click");
    expect(wrapper.text()).toContain("Workflow activity");
    expect(wrapper.text()).toContain("No robot connection is configured.");
  });

  it("explains that live capture requires the desktop runtime", async () => {
    const wrapper = mount(App);
    const startButton = wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Start push-to-talk");
    if (!startButton) {
      throw new Error("Push-to-talk start button was not rendered.");
    }
    await startButton.trigger("click");

    expect(wrapper.text()).toContain(
      "Local voice is available in the desktop app after the Whisper model is installed",
    );
    expect(
      wrapper.get('aside[aria-label="Conversation controls and tools"] [role="status"]').text(),
    ).toBe("Voice session unavailable");
  });

  it("keeps the transcript empty until local speech updates arrive", () => {
    const wrapper = mount(TranscriptPanel, {
      props: { entries: [], state: "idle" },
    });

    expect(wrapper.text()).toContain("Start push-to-talk to see your words appear here.");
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

  it("offers an explicit stop control while the microphone is active", async () => {
    const wrapper = mount(VoicePanel, {
      props: { state: "listening", errorMessage: "" },
    });

    const stopButton = wrapper.get("button");
    expect(stopButton.text()).toBe("Stop microphone");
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

  it("requires non-sensitive demo confirmation and resets it for new transcript text", async () => {
    const wrapper = mount(QwenFeedbackPanel, {
      props: {
        transcript: "Synthetic demo sentence.",
        loading: false,
        errorMessage: "",
        apiStatus: "connected",
      },
    });

    const requestButton = wrapper.get("#request-feedback");
    expect((requestButton.element as HTMLButtonElement).disabled).toBe(true);

    await wrapper.get("input[type='checkbox']").setValue(true);
    expect((requestButton.element as HTMLButtonElement).disabled).toBe(false);
    await requestButton.trigger("click");
    expect(wrapper.emitted("request")).toHaveLength(1);

    await wrapper.setProps({ transcript: "Another synthetic sentence." });
    expect((wrapper.get("input[type='checkbox']").element as HTMLInputElement).checked).toBe(false);
  });

  it("explains how to restore a disconnected feedback API", async () => {
    const wrapper = mount(QwenFeedbackPanel, {
      props: {
        transcript: "Synthetic demo sentence.",
        loading: false,
        errorMessage: "",
        apiStatus: "disconnected",
      },
    });

    expect(wrapper.text()).toContain("Local feedback API not connected");
    expect(wrapper.text()).toContain("sh desktop/commands-backend");
    expect((wrapper.get("#request-feedback").element as HTMLButtonElement).disabled).toBe(true);

    await wrapper.get('[aria-label="Retry local feedback API connection"]').trigger("click");
    expect(wrapper.emitted("checkConnection")).toHaveLength(1);
  });

  it("shows a clear local API connection state", () => {
    const wrapper = mount(TopBar, { props: { apiStatus: "connected" } });
    expect(wrapper.text()).toContain("Local API connected");
  });
});

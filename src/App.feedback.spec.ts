// @vitest-environment jsdom

import { flushPromises, mount } from "@vue/test-utils";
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
}));

vi.mock("./services/feedback", () => ({
  checkDemoApi: mocks.checkDemoApi,
  requestDemoFeedback: mocks.requestDemoFeedback,
}));

vi.mock("./services/voice", () => ({
  hasLocalWhisperModel: mocks.hasLocalWhisperModel,
  installLocalWhisperModel: mocks.installLocalWhisperModel,
  startVoiceCapture: mocks.startVoiceCapture,
  stopVoiceCapture: mocks.stopVoiceCapture,
  subscribeToVoiceUpdates: mocks.subscribeToVoiceUpdates,
}));

import App from "./App.vue";

describe("feedback request lifecycle", () => {
  let sendVoiceUpdate: ((update: VoiceUpdate) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    sendVoiceUpdate = undefined;
    mocks.checkDemoApi.mockResolvedValue(true);
    mocks.hasLocalWhisperModel.mockResolvedValue(false);
    mocks.subscribeToVoiceUpdates.mockImplementation(
      async (onUpdate: (update: VoiceUpdate) => void) => {
        sendVoiceUpdate = onUpdate;
        return () => {};
      },
    );
  });

  async function completeTurnWithTranscript(
    wrapper: ReturnType<typeof mount>,
    text: string,
  ) {
    sendVoiceUpdate?.({ state: "listening", text });
    await flushPromises();
    sendVoiceUpdate?.({ state: "idle" });
    await flushPromises();
    expect(wrapper.text()).toContain(text);
    await wrapper.get("#transcript-draft").setValue(text);
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Confirm draft"))!
      .trigger("click");
    await flushPromises();
  }

  it("shows a response for the submitted transcript when more words arrive while waiting", async () => {
    let finishRequest:
      | ((result: { feedback: string; model: string }) => void)
      | undefined;
    mocks.requestDemoFeedback.mockReturnValue(
      new Promise<{ feedback: string; model: string }>((resolve) => {
        finishRequest = resolve;
      }),
    );

    const wrapper = mount(App);
    await flushPromises();
    expect(mocks.subscribeToVoiceUpdates).toHaveBeenCalledTimes(1);
    expect(sendVoiceUpdate).toBeDefined();
    expect(wrapper.text()).toContain("Local feedback API connected");

    await completeTurnWithTranscript(wrapper, "First synthetic sentence for feedback.");

    await wrapper.get('input[type="checkbox"]').setValue(true);
    expect(
      (wrapper.get("#request-feedback").element as HTMLButtonElement).disabled,
    ).toBe(false);
    await wrapper.get("#request-feedback").trigger("click");
    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "First synthetic sentence for feedback.",
    );

    sendVoiceUpdate?.({ state: "idle", text: "Another sentence arrives after submit." });
    await flushPromises();
    finishRequest?.({
      feedback: "Synthetic communication feedback.",
      model: "qwen-demo",
    });
    await flushPromises();

    expect(wrapper.text()).toContain("Synthetic communication feedback.");
    expect(wrapper.text()).toContain("This response is based on an earlier transcript.");
    expect(wrapper.text()).toContain("you do not need to re-record");
    expect(mocks.requestDemoFeedback).toHaveBeenCalledTimes(1);
  });

  it("blocks feedback while listening and requires stop plus draft review", async () => {
    const wrapper = mount(App);
    await flushPromises();

    sendVoiceUpdate?.({
      state: "listening",
      text: "Synthetic listening transcript that should not submit yet.",
    });
    await flushPromises();

    expect(wrapper.text()).toContain("Stop listening to end your turn");
    expect(
      (wrapper.get("#request-feedback").element as HTMLButtonElement).disabled,
    ).toBe(true);

    mocks.stopVoiceCapture.mockResolvedValue(undefined);
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Stop listening"))!
      .trigger("click");
    expect(mocks.stopVoiceCapture).toHaveBeenCalledTimes(1);
    sendVoiceUpdate?.({ state: "idle" });
    await flushPromises();

    expect(wrapper.text()).toMatch(/Review before feedback|review transcript/i);
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Confirm draft"))!
      .trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Transcript draft confirmed");
  });

  it("rejects too-short draft text with a clear validation message", async () => {
    const wrapper = mount(App);
    await flushPromises();

    await wrapper.get("#transcript-draft").setValue("too short");
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("Confirm draft"))!
      .trigger("click");
    await flushPromises();

    expect(wrapper.text()).toMatch(/at least 3 words/i);
    expect(
      (wrapper.get("#request-feedback").element as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("rechecks the local API after the user asks to retry the connection", async () => {
    mocks.checkDemoApi
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const wrapper = mount(App);
    await flushPromises();
    expect(wrapper.text()).toContain("Local feedback API not connected");

    await wrapper
      .get('[aria-label="Retry local feedback API connection"]')
      .trigger("click");
    await flushPromises();

    expect(mocks.checkDemoApi).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("Local API connected");
    expect(wrapper.text()).toContain("Local feedback API connected");
  });

  it("preserves draft confirmation when Start listening fails", async () => {
    mocks.startVoiceCapture.mockRejectedValue(new Error("no mic"));
    const wrapper = mount(App);
    await flushPromises();

    await completeTurnWithTranscript(wrapper, "Confirmed synthetic sentence for draft retention.");
    expect(wrapper.text()).toContain("Transcript draft confirmed");

    await wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Start listening")!
      .trigger("click");
    await flushPromises();

    expect(mocks.startVoiceCapture).toHaveBeenCalled();
    expect(wrapper.text()).toContain("Transcript draft confirmed");
    expect(wrapper.text()).toContain("Voice unavailable for a new turn");
  });
});

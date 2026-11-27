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
    sendVoiceUpdate?.({ state: "idle", text: "First synthetic sentence." });
    await flushPromises();
    expect(wrapper.text()).toContain("First synthetic sentence.");

    await wrapper.get('input[type="checkbox"]').setValue(true);
    expect(
      (wrapper.get("#request-feedback").element as HTMLButtonElement).disabled,
    ).toBe(false);
    await wrapper.get("#request-feedback").trigger("click");
    expect(mocks.requestDemoFeedback).toHaveBeenCalledWith(
      "First synthetic sentence.",
    );

    sendVoiceUpdate?.({ state: "idle", text: "Another sentence arrives." });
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
});

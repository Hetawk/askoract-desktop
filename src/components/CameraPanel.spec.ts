// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/captureSurface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/captureSurface")>();
  return {
    ...actual,
    readEnvCaptureSurface: () => "web",
    resolveCaptureSurface: () => "web" as const,
    shouldAutoStartCamera: () => true,
  };
});

import CameraPanel from "./CameraPanel.vue";
import { mountWithI18n } from "../i18n/testUtils";

describe("CameraPanel circle error visibility and recovery", () => {
  const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalMediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
    } else {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });

  it("shows visible actionable error and Retry button on NotReadableError in circle mode", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const fakeTrack = {
      label: "USB 4K Camera",
      stop: vi.fn(),
      addEventListener: vi.fn(),
    };
    const fakeStream = {
      getTracks: () => [fakeTrack],
      getVideoTracks: () => [fakeTrack],
    } as unknown as MediaStream;

    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("Device in use"), { name: "NotReadableError" }),
      )
      .mockResolvedValueOnce(fakeStream);

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    const wrapper = mountWithI18n(CameraPanel, {
      props: { variant: "circle", autoStart: true },
    });
    await flushPromises();

    const banner = wrapper.get('[data-testid="camera-error-message"]');
    expect(banner.classes()).not.toContain("sr-only");
    expect(banner.text()).toMatch(/in use/i);
    expect(wrapper.get('[data-testid="camera-in-use-tip"]').text()).toMatch(
      /127\.0\.0\.1:1420|browser|Cursor/i,
    );
    expect(wrapper.get('[data-testid="start-camera"]').text()).toBe("Retry camera");

    await wrapper.get('[data-testid="start-camera"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="camera-error-message"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="stop-camera"]').text()).toBe("Stop camera");
  });
});

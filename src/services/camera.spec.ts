// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import {
  analyzeFrameQuality,
  canCaptureStill,
  canSendFrameToVisionApi,
  canStartCamera,
  canStopCamera,
  describeCameraError,
  isCameraApiAvailable,
} from "./camera";

function makeImageData(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number],
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fill(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  // jsdom may lack ImageData; the analyzer only needs data/width/height.
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

describe("camera consent and state gates", () => {
  it("requires an explicit user gesture before starting", () => {
    expect(canStartCamera({ state: "off", userGesture: false })).toBe(false);
    expect(canStartCamera({ state: "off", userGesture: true })).toBe(true);
    expect(canStartCamera({ state: "live", userGesture: true })).toBe(false);
    expect(canStartCamera({ state: "requesting", userGesture: true })).toBe(false);
  });

  it("allows restart from denied or error after another gesture", () => {
    expect(canStartCamera({ state: "denied", userGesture: true })).toBe(true);
    expect(canStartCamera({ state: "error", userGesture: true })).toBe(true);
    expect(canStartCamera({ state: "unavailable", userGesture: true })).toBe(false);
  });

  it("stops only while requesting or live", () => {
    expect(canStopCamera({ state: "live", userGesture: true })).toBe(true);
    expect(canStopCamera({ state: "requesting", userGesture: true })).toBe(true);
    expect(canStopCamera({ state: "off", userGesture: true })).toBe(false);
    expect(canStopCamera({ state: "live", userGesture: false })).toBe(false);
  });

  it("captures stills only while live with a stream", () => {
    expect(canCaptureStill({ state: "live", hasLiveStream: true })).toBe(true);
    expect(canCaptureStill({ state: "live", hasLiveStream: false })).toBe(false);
    expect(canCaptureStill({ state: "off", hasLiveStream: true })).toBe(false);
  });

  it("refuses vision API upload without consent and enablement", () => {
    expect(
      canSendFrameToVisionApi({
        userConfirmedNonSensitive: true,
        explicitSendAction: true,
        visionUploadEnabled: false,
      }),
    ).toBe(false);
    expect(
      canSendFrameToVisionApi({
        userConfirmedNonSensitive: false,
        explicitSendAction: true,
        visionUploadEnabled: true,
      }),
    ).toBe(false);
    expect(
      canSendFrameToVisionApi({
        userConfirmedNonSensitive: true,
        explicitSendAction: false,
        visionUploadEnabled: true,
      }),
    ).toBe(false);
    expect(
      canSendFrameToVisionApi({
        userConfirmedNonSensitive: true,
        explicitSendAction: true,
        visionUploadEnabled: true,
      }),
    ).toBe(true);
  });
});

describe("camera error mapping", () => {
  it("maps permission denial to denied", () => {
    const result = describeCameraError({ name: "NotAllowedError" });
    expect(result.state).toBe("denied");
    expect(result.message).toMatch(/permission was denied/i);
  });

  it("maps missing devices to unavailable", () => {
    const result = describeCameraError({ name: "NotFoundError" });
    expect(result.state).toBe("unavailable");
  });
});

describe("local quality cue (synthetic demo)", () => {
  it("flags a flat dark frame for recapture", () => {
    const frame = makeImageData(32, 32, () => [8, 8, 8]);
    const cue = analyzeFrameQuality(frame, 1_700_000_000_000);
    expect(cue.retention).toBe("local_memory_only");
    expect(cue.suggestRecapture).toBe(true);
    expect(cue.level).toBe("too_dark");
    expect(cue.label).toMatch(/demo cue/i);
  });

  it("accepts a high-contrast checkerboard as usable for demo", () => {
    const frame = makeImageData(48, 48, (x, y) =>
      (x + y) % 2 === 0 ? [240, 240, 240] : [10, 10, 10],
    );
    const cue = analyzeFrameQuality(frame);
    expect(cue.suggestRecapture).toBe(false);
    expect(cue.level).toBe("ok");
    expect(cue.score).toBeGreaterThan(0.28);
  });
});

describe("camera API availability", () => {
  it("reports a boolean without starting capture", () => {
    const devices = navigator.mediaDevices;
    if (!devices) {
      expect(isCameraApiAvailable()).toBe(false);
      return;
    }
    const spy = vi.spyOn(devices, "getUserMedia");
    expect(typeof isCameraApiAvailable()).toBe("boolean");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

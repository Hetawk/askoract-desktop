// @vitest-environment node

import { describe, expect, it } from "vitest";
import { shouldYieldCameraToPeer } from "./cameraOwner";

describe("cameraOwner", () => {
  it("yields browser surfaces when the native Tauri window claims the camera", () => {
    expect(
      shouldYieldCameraToPeer({
        localSurface: "browser-shared",
        remoteSurface: "tauri",
        remoteOwnerId: "native",
        localOwnerId: "browser",
      }),
    ).toBe(true);
    expect(
      shouldYieldCameraToPeer({
        localSurface: "web",
        remoteSurface: "tauri",
        remoteOwnerId: "native",
        localOwnerId: "web",
      }),
    ).toBe(true);
  });

  it("does not yield the native window to a browser tab", () => {
    expect(
      shouldYieldCameraToPeer({
        localSurface: "tauri",
        remoteSurface: "browser-shared",
        remoteOwnerId: "browser",
        localOwnerId: "native",
      }),
    ).toBe(false);
  });
});

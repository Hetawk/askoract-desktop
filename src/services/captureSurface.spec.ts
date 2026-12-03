// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  resolveCaptureSurface,
  shouldAutoStartCamera,
} from "./captureSurface";

describe("captureSurface", () => {
  it("prefers Tauri even when the Vite env says web", () => {
    expect(
      resolveCaptureSurface({ isTauri: true, envSurface: "web" }),
    ).toBe("tauri");
  });

  it("treats intentional --web launches as web", () => {
    expect(
      resolveCaptureSurface({ isTauri: false, envSurface: "web" }),
    ).toBe("web");
  });

  it("treats unmarked browser tabs of the Vite URL as shared", () => {
    expect(resolveCaptureSurface({ isTauri: false, envSurface: null })).toBe(
      "browser-shared",
    );
    expect(
      resolveCaptureSurface({ isTauri: false, envSurface: "tauri-dev" }),
    ).toBe("browser-shared");
  });

  it("auto-starts camera only on tauri and intentional web", () => {
    expect(shouldAutoStartCamera("tauri")).toBe(true);
    expect(shouldAutoStartCamera("web")).toBe(true);
    expect(shouldAutoStartCamera("browser-shared")).toBe(false);
  });
});

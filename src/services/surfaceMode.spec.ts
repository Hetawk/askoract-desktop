// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SURFACE_MODE_STORAGE_KEY,
  readSurfaceMode,
  switchSurfaceMode,
} from "./surfaceMode";

describe("surface mode", () => {
  beforeEach(() => localStorage.clear());

  it("opens the staff workspace unless the kiosk was chosen", () => {
    expect(readSurfaceMode()).toBe("workspace");
    localStorage.setItem(SURFACE_MODE_STORAGE_KEY, "anything");
    expect(readSurfaceMode()).toBe("workspace");
    localStorage.setItem(SURFACE_MODE_STORAGE_KEY, "kiosk");
    expect(readSurfaceMode()).toBe("kiosk");
  });

  it("remembers the choice and reloads once", () => {
    const reload = vi.fn();
    switchSurfaceMode("kiosk", reload);
    expect(readSurfaceMode()).toBe("kiosk");
    switchSurfaceMode("workspace", reload);
    expect(readSurfaceMode()).toBe("workspace");
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

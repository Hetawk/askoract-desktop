// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  AUTO_SPEAK_STORAGE_KEY,
  persistAutoSpeak,
  readStoredAutoSpeak,
} from "./autoSpeak";

describe("autoSpeak preference", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("defaults to on so new replies are spoken without a click", () => {
    expect(readStoredAutoSpeak()).toBe(true);
  });

  it("persists an off preference", () => {
    persistAutoSpeak(false);
    expect(localStorage.getItem(AUTO_SPEAK_STORAGE_KEY)).toBe("0");
    expect(readStoredAutoSpeak()).toBe(false);
  });

  it("persists an on preference", () => {
    persistAutoSpeak(false);
    persistAutoSpeak(true);
    expect(readStoredAutoSpeak()).toBe(true);
  });
});

// @vitest-environment node

import { describe, expect, it } from "vitest";
import { detectInitialLocale, isAppLocale, messages } from "./index";

describe("locale helpers", () => {
  it("recognizes supported locales", () => {
    expect(isAppLocale("en")).toBe(true);
    expect(isAppLocale("zh-CN")).toBe(true);
    expect(isAppLocale("fr")).toBe(false);
  });

  it("prefers stored locale over browser language", () => {
    expect(detectInitialLocale("zh-CN", "en-US")).toBe("zh-CN");
    expect(detectInitialLocale(null, "zh-TW")).toBe("zh-CN");
    expect(detectInitialLocale(null, "en-GB")).toBe("en");
  });

  it("keeps EN and ZH catalogs keyed the same", () => {
    const enKeys = Object.keys(messages.en).sort();
    const zhKeys = Object.keys(messages["zh-CN"]).sort();
    expect(zhKeys).toEqual(enKeys);
  });
});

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

  it("has every nested string in both locales with matching {placeholders}", () => {
    const flatten = (node: unknown, prefix = ""): Record<string, string> =>
      Object.entries(node as Record<string, unknown>).reduce<Record<string, string>>(
        (acc, [key, value]) => {
          const path = prefix ? `${prefix}.${key}` : key;
          return typeof value === "string"
            ? { ...acc, [path]: value }
            : { ...acc, ...flatten(value, path) };
        },
        {},
      );
    const en = flatten(messages.en);
    const zh = flatten(messages["zh-CN"]);
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const [key, value] of Object.entries(en)) {
      expect(zh[key]?.trim(), `zh-CN ${key} must not be empty`).toBeTruthy();
      expect(placeholders(zh[key]), `placeholders of ${key}`).toBe(placeholders(value));
    }
    for (const key of [
      "voice.modeWake",
      "voice.modeDirect",
      "voice.heardHint",
      "voice.stateListening",
      "transcript.speakNow",
      "agent.pressTalk",
    ]) {
      expect(zh[key]).not.toBe(en[key]);
    }
  });
});

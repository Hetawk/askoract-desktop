// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { DEFAULT_WAKE_PHRASE } from "../config/wake";
import {
  normalizeForWakeMatch,
  transcriptContainsWakePhrase,
  wakeSpeechAvailability,
} from "./wakePhrase";

describe("wake phrase matching", () => {
  it("normalizes punctuation and case", () => {
    expect(normalizeForWakeMatch("Hey, AskOrAct!")).toBe("hey askoract");
  });

  it("detects the default wake phrase in continuous speech", () => {
    expect(
      transcriptContainsWakePhrase("please wait hey askoract can you help", DEFAULT_WAKE_PHRASE),
    ).toBe(true);
    expect(transcriptContainsWakePhrase("hello there", DEFAULT_WAKE_PHRASE)).toBe(false);
  });

  it("reports speech API availability without throwing", () => {
    expect(["available", "unsupported"]).toContain(wakeSpeechAvailability());
  });
});

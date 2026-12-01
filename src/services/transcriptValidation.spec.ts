// @vitest-environment node

import { describe, expect, it } from "vitest";
import { validateTranscriptDraft } from "./transcriptValidation";

describe("validateTranscriptDraft", () => {
  it("rejects empty input", () => {
    const result = validateTranscriptDraft("   ");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/Speak a short turn/i);
    }
  });

  it("rejects too-short input", () => {
    const result = validateTranscriptDraft("hi there");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/at least 3 words/i);
    }
  });

  it("rejects common noise / false-recognition phrases", () => {
    const result = validateTranscriptDraft("Thanks for watching.");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/noise|false recognition/i);
    }
  });

  it("accepts a clear synthetic utterance", () => {
    const result = validateTranscriptDraft(
      "  Please summarize this synthetic demo referral question.  ",
    );
    expect(result).toEqual({
      ok: true,
      normalized: "Please summarize this synthetic demo referral question.",
    });
  });
});

// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createAppI18n, validationReasonMessage } from "../i18n";
import { validateTranscriptDraft } from "./transcriptValidation";

describe("validateTranscriptDraft", () => {
  it("rejects empty input", () => {
    const result = validateTranscriptDraft("   ");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("empty");
    }
  });

  it("rejects too-short input", () => {
    const result = validateTranscriptDraft("hi there");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("too_short");
    }
  });

  it("rejects common noise / false-recognition phrases", () => {
    const result = validateTranscriptDraft("Thanks for watching.");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("noise");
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

  it("maps validation codes to localized reasons", () => {
    const en = createAppI18n("en");
    expect(validationReasonMessage(en.global.t, "empty")).toMatch(/Speak a short turn/i);
    const zh = createAppI18n("zh-CN");
    expect(validationReasonMessage(zh.global.t, "empty")).toContain("一小段");
  });
});

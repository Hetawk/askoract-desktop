// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createAppI18n, validationReasonMessage } from "../i18n";
import {
  MAX_HEARD_HINT_CHARS,
  sanitizeHeardHint,
  stripTranscriptNoise,
  validateTranscriptDraft,
} from "./transcriptValidation";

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

  it("rejects common noise / Whisper hallucination phrases", () => {
    for (const sample of [
      "Thanks for watching.",
      "[BLANK_AUDIO]",
      "[GUNSHOT]",
      "See you next time!",
      "Thank you.",
      "(music playing)",
    ]) {
      const result = validateTranscriptDraft(sample);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(["noise", "empty"]).toContain(result.code);
      }
    }
  });

  it("strips bracketed sound markers while preserving real speech", () => {
    expect(stripTranscriptNoise("[MUSIC] Please clarify this referral question.")).toBe(
      "Please clarify this referral question.",
    );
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

describe("sanitizeHeardHint", () => {
  it("hides silence phantoms so the hint never shows 'Thank you.'", () => {
    for (const phantom of ["Thank you.", "[BLANK_AUDIO]", "you", "Thanks for watching.", " . ", "x", ""]) {
      expect(sanitizeHeardHint(phantom)).toBe("");
    }
  });

  it("keeps what was actually heard, collapsed and printable", () => {
    expect(sanitizeHeardHint("  Hey,\n ox\todds  ")).toBe("Hey, ox odds");
    expect(sanitizeHeardHint("He acts art.")).toBe("He acts art.");
    expect(sanitizeHeardHint("你好 世界")).toBe("你好 世界");
  });

  it("caps long text with an ellipsis", () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const hint = sanitizeHeardHint(long);
    expect(Array.from(hint).length).toBeLessThanOrEqual(MAX_HEARD_HINT_CHARS);
    expect(hint.endsWith("…")).toBe(true);
  });
});

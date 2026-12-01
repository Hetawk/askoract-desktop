export type TranscriptValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; reason: string };

/** Minimum length for a feedback-worthy demo utterance. */
export const MIN_TRANSCRIPT_CHARS = 12;
export const MIN_TRANSCRIPT_WORDS = 3;

/** Common Whisper false positives / silence hallucinations (non-exhaustive). */
const NOISE_PATTERNS: RegExp[] = [
  /^[\s.,;:!?\-–—…·•]+$/,
  /^(you\.?)$/i,
  /^(thanks? for watching\.?)$/i,
  /^(thank you\.?)$/i,
  /^(subscribe\.?)$/i,
  /^(music playing\.?)$/i,
  /^(\[?\s*silence\s*\]?\.?)$/i,
  /^(uh+|um+|ah+|hmm+)\.?$/i,
];

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Validate transcript text before requesting demo feedback.
 * Fail-closed: empty, too short, or noise-like input is rejected with a clear reason.
 */
export function validateTranscriptDraft(raw: string): TranscriptValidationResult {
  const normalized = raw.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return {
      ok: false,
      reason: "Speak a short turn before AskOrAct can respond.",
    };
  }

  if (NOISE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return {
      ok: false,
      reason:
        "That transcript looks like noise or a false recognition. Edit it or speak a clearer turn.",
    };
  }

  if (normalized.length < MIN_TRANSCRIPT_CHARS || wordCount(normalized) < MIN_TRANSCRIPT_WORDS) {
    return {
      ok: false,
      reason: `Need at least ${MIN_TRANSCRIPT_WORDS} words (~${MIN_TRANSCRIPT_CHARS} characters) of clear speech before a response.`,
    };
  }

  return { ok: true, normalized };
}

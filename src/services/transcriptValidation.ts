export type TranscriptValidationCode = "empty" | "noise" | "too_short";

export type TranscriptValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; code: TranscriptValidationCode };

/** Minimum length for a feedback-worthy demo utterance. */
export const MIN_TRANSCRIPT_CHARS = 12;
export const MIN_TRANSCRIPT_WORDS = 3;

const BRACKET_MARKER_RE = /\[[^\]]*\]|\((?:music|music playing|applause|laughter|silence|blank_audio|blank audio|gunshot|inaudible|sigh|cough|noise)\)|♪|♫/gi;

/** Common Whisper false positives / silence hallucinations (non-exhaustive). */
const NOISE_PATTERNS: RegExp[] = [
  /^[\s.,;:!?\-–—…·•]+$/,
  /^(you\.?)$/i,
  /^(thanks? for watching\.?)$/i,
  /^(thank you for watching\.?)$/i,
  /^(thank you for listening\.?)$/i,
  /^(thank you(?: very much)?[.!]?)$/i,
  /^(see you (?:next time|soon|later)[.!]?)$/i,
  /^(bye(?:[- ]bye)?[.!]?)$/i,
  /^(goodbye[.!]?)$/i,
  /^(subscribe[.!]?)$/i,
  /^(please subscribe[.!]?)$/i,
  /^(like and subscribe[.!]?)$/i,
  /^(music(?: playing)?\.?)$/i,
  /^(blank[_\s]audio\.?)$/i,
  /^(gunshot\.?)$/i,
  /^(\[?\s*silence\s*\]?\.?)$/i,
  /^(uh+|um+|ah+|hmm+|mhm+)\.?$/i,
];

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Remove Whisper bracket/sound markers before rendering or validating a draft. */
export function stripTranscriptNoise(raw: string): string {
  return raw
    .replace(BRACKET_MARKER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validate transcript text before requesting demo feedback.
 * Fail-closed: empty, too short, or noise-like input is rejected with a stable code.
 */
export function validateTranscriptDraft(raw: string): TranscriptValidationResult {
  const cleaned = stripTranscriptNoise(raw);
  const normalized = cleaned.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return { ok: false, code: "empty" };
  }

  if (NOISE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return { ok: false, code: "noise" };
  }

  if (normalized.length < MIN_TRANSCRIPT_CHARS || wordCount(normalized) < MIN_TRANSCRIPT_WORDS) {
    return { ok: false, code: "too_short" };
  }

  return { ok: true, normalized };
}

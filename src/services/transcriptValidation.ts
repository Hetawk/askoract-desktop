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
  // Common Whisper silence phantoms in Chinese.
  /^(谢谢(观看|收看|大家)?[。.!！]?)$/,
  /^(请?(不吝)?点赞.{0,12}(订阅|关注).*)$/,
  /^(字幕.{0,20})$/,
];

/** Chinese has no spaces between words, so count characters instead. */
const CJK_CHAR_RE = /[\u3400-\u9fff\uf900-\ufaff]/g;
export const MIN_TRANSCRIPT_CJK_CHARS = 4;

function cjkCharCount(text: string): number {
  return (text.match(CJK_CHAR_RE) ?? []).length;
}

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

  if (cjkCharCount(normalized) >= MIN_TRANSCRIPT_CJK_CHARS) {
    return { ok: true, normalized };
  }

  if (normalized.length < MIN_TRANSCRIPT_CHARS || wordCount(normalized) < MIN_TRANSCRIPT_WORDS) {
    return { ok: false, code: "too_short" };
  }

  return { ok: true, normalized };
}

/** Longest "Heard …" hint shown while waiting for the wake phrase (characters). */
export const MAX_HEARD_HINT_CHARS = 72;

/**
 * Sanitize decoded-but-not-woken speech for the short "Heard …" hint. Drops
 * silence phantoms ("Thank you."), control characters and near-empty text, then
 * caps the length. Returns "" when nothing should be shown.
 */
export function sanitizeHeardHint(raw: string): string {
  const printable = Array.from(stripTranscriptNoise(raw))
    .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? " " : char))
    .join("");
  const collapsed = printable.replace(/\s+/g, " ").trim();
  if (!collapsed || NOISE_PATTERNS.some((pattern) => pattern.test(collapsed))) {
    return "";
  }
  if ((collapsed.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) {
    return "";
  }
  const chars = Array.from(collapsed);
  if (chars.length <= MAX_HEARD_HINT_CHARS) {
    return collapsed;
  }
  return `${chars.slice(0, MAX_HEARD_HINT_CHARS - 1).join("").trimEnd()}…`;
}

/**
 * Graceful conversation closers after a reply (follow-up window).
 * Wake-path phantoms like lone “Thank you.” stay filtered in Rust; this only
 * runs on real post-reply capture segments.
 */

const CLOSER_PATTERNS: RegExp[] = [
  /^thanks?(?:\s+you)?[!?.]*$/i,
  /^thank\s+you(?:\s+(?:so|very)\s+much)?[!?.]*$/i,
  /^that(?:'s|\s+is)\s+all[!?.]*$/i,
  /^that(?:'s|\s+is)\s+it[!?.]*$/i,
  /^all\s+set[!?.]*$/i,
  /^i(?:'m|\s+am)\s+good[!?.]*$/i,
  /^no(?:thing)?\s+else[!?.]*$/i,
  /^bye[!?.]*$/i,
  /^goodbye[!?.]*$/i,
  /^谢谢(?:了|你|您)?[!?.。！]*$/,
  /^多谢[!?.。！]*$/,
  /^没(?:有)?了[!?.。！]*$/,
  /^就这样[!?.。！]*$/,
  /^好的?[!?.。！]*$/,
];

export function normalizeCloserText(text: string): string {
  return text
    .trim()
    .replace(/^[\s"'“”‘’«»]+|[\s"'“”‘’«»]+$/g, "")
    .replace(/\s+/g, " ");
}

/** True when the utterance is only a polite closer (not a new clinical ask). */
export function isConversationCloser(text: string): boolean {
  const normalized = normalizeCloserText(text);
  if (!normalized || normalized.length > 48) {
    return false;
  }
  // Reject closers that still look like a question / ask.
  if (/[?]/.test(normalized) || /\b(what|how|why|should|can we|please)\b/i.test(normalized)) {
    return false;
  }
  return CLOSER_PATTERNS.some((pattern) => pattern.test(normalized));
}

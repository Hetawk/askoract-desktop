/**
 * Default spoken wake phrase; keep lowercase alphanumeric for matching.
 * UI chrome may be Chinese, but the wake utterance stays English unless
 * overridden via `VITE_WAKE_PHRASE` (see README language section).
 */
export const DEFAULT_WAKE_PHRASE = "Hey AskOrAct";

/** Normalized form used for detection (letters/digits/spaces only). */
export const DEFAULT_WAKE_PHRASE_NORMALIZED = "hey askoract";

/**
 * Optional override via Vite env, e.g. VITE_WAKE_PHRASE="Hey AskOrAct".
 * Empty or missing falls back to the default.
 */
export function resolveWakePhrase(
  envValue: string | undefined = import.meta.env.VITE_WAKE_PHRASE,
): string {
  const trimmed = typeof envValue === "string" ? envValue.trim() : "";
  return trimmed || DEFAULT_WAKE_PHRASE;
}

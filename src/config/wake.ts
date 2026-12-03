/**
 * Default spoken wake phrase for the clinical agent name (Acuract).
 * Product/UI brand stays AskOrAct; voice wake uses "Hey Acuract".
 * Pronunciation: Ah-KYUR-akt / uh-cure-act (see branding notes).
 * Override via `VITE_WAKE_PHRASE` (see README / .env.example).
 */
export const DEFAULT_WAKE_PHRASE = "Hey Acuract";

/** Normalized form used for detection (letters/digits/spaces only). */
export const DEFAULT_WAKE_PHRASE_NORMALIZED = "hey acuract";

/**
 * Optional override via Vite env, e.g. VITE_WAKE_PHRASE="Hey Acuract".
 * Empty or missing falls back to the default.
 */
export function resolveWakePhrase(
  envValue: string | undefined = import.meta.env.VITE_WAKE_PHRASE,
): string {
  const trimmed = typeof envValue === "string" ? envValue.trim() : "";
  return trimmed || DEFAULT_WAKE_PHRASE;
}

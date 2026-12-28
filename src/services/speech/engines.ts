/**
 * Speech output engines, in one place so a voice can be swapped.
 *
 * To add an engine: add its id to SPEECH_ENGINES (best first), say when it
 * is available in SpeechEngineAvailability, and handle it where replies are
 * spoken. Nothing else needs to know which engine is in use.
 */
export type SpeechEngineId = "kokoro-spark" | "system";
export type SpeechEnginePreference = "auto" | SpeechEngineId;

/** Best voice first. "auto" walks this list and takes the first one that works. */
export const SPEECH_ENGINES: readonly SpeechEngineId[] = ["kokoro-spark", "system"];

export type SpeechEngineAvailability = Record<SpeechEngineId, boolean>;

/**
 * Which engine speaks the next reply. A specific choice is never silently
 * replaced by another voice: if it is unavailable the answer is null and the
 * app says so instead of speaking with something else.
 */
export function resolveSpeechEngine(
  preference: SpeechEnginePreference,
  available: SpeechEngineAvailability,
): SpeechEngineId | null {
  if (preference !== "auto") {
    return available[preference] ? preference : null;
  }
  return SPEECH_ENGINES.find((engine) => available[engine]) ?? null;
}

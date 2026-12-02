import type { VoiceMode } from "../types/voice";

export const VOICE_MODE_STORAGE_KEY = "askoract.desktop.voiceMode";
export const DEFAULT_VOICE_MODE: VoiceMode = "wake";

export function isVoiceMode(value: string | null | undefined): value is VoiceMode {
  return value === "wake" || value === "direct";
}

/** Saved choice, else the hands-free wake-phrase default. */
export function readStoredVoiceMode(): VoiceMode {
  if (typeof localStorage === "undefined") {
    return DEFAULT_VOICE_MODE;
  }
  try {
    const stored = localStorage.getItem(VOICE_MODE_STORAGE_KEY);
    return isVoiceMode(stored) ? stored : DEFAULT_VOICE_MODE;
  } catch {
    return DEFAULT_VOICE_MODE;
  }
}

export function persistVoiceMode(mode: VoiceMode): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(VOICE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore quota / private-mode failures; the in-memory choice still applies.
  }
}

/** Speech path language (ASR/TTS). Independent from UI locale. */

export type SpeechLanguage = "en" | "zh-CN" | "fr";

export const SPEECH_LANGUAGE_STORAGE_KEY = "askoract.desktop.speechLanguage";
export const DEFAULT_SPEECH_LANGUAGE: SpeechLanguage = "en";

export function isSpeechLanguage(
  value: string | null | undefined,
): value is SpeechLanguage {
  return value === "en" || value === "zh-CN" || value === "fr";
}

export function readStoredSpeechLanguage(): SpeechLanguage {
  if (typeof localStorage === "undefined") {
    return DEFAULT_SPEECH_LANGUAGE;
  }
  try {
    const stored = localStorage.getItem(SPEECH_LANGUAGE_STORAGE_KEY);
    return isSpeechLanguage(stored) ? stored : DEFAULT_SPEECH_LANGUAGE;
  } catch {
    return DEFAULT_SPEECH_LANGUAGE;
  }
}

export function persistSpeechLanguage(lang: SpeechLanguage): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(SPEECH_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore quota / private-mode failures.
  }
}

/** BCP-47 tag for Web Speech Synthesis / recognition hints. */
export function speechLanguageToBcp47(lang: SpeechLanguage): string {
  switch (lang) {
    case "zh-CN":
      return "zh-CN";
    case "fr":
      return "fr-FR";
    default:
      return "en-US";
  }
}

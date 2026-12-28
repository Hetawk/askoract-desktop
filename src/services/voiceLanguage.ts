import type { SparkVoice } from "./modelPreferences";
import type { SpeechLanguage } from "./speechLanguage";

/** Kokoro voice ids start with a language letter: a/b English, z Mandarin, f French. */
const KOKORO_PREFIXES: Record<SpeechLanguage, string[]> = {
  en: ["a", "b"],
  "zh-CN": ["z"],
  fr: ["f"],
};

const BCP47_PREFIX: Record<SpeechLanguage, string> = {
  en: "en",
  "zh-CN": "zh",
  fr: "fr",
};

export function sparkVoiceMatchesLanguage(
  voiceId: string,
  language: SpeechLanguage,
): boolean {
  return KOKORO_PREFIXES[language].includes(voiceId.charAt(0));
}

/**
 * Keep the chosen Spark voice when it speaks the language; otherwise pick the
 * first voice that does. Returns null when the service has no voice for it.
 */
export function pickSparkVoice(
  voices: SparkVoice[],
  language: SpeechLanguage,
  current: string,
): string | null {
  if (
    sparkVoiceMatchesLanguage(current, language) &&
    voices.some((voice) => voice.id === current)
  ) {
    return current;
  }
  return voices.find((voice) => sparkVoiceMatchesLanguage(voice.id, language))?.id ?? null;
}

/** A pinned system voice in another language would mispronounce the reply. */
export function systemVoiceMatchesLanguage(
  voiceLang: string | undefined,
  language: SpeechLanguage,
): boolean {
  return (voiceLang ?? "").toLowerCase().startsWith(BCP47_PREFIX[language]);
}

/** Speech language that goes with a screen language. */
export function speechLanguageForLocale(locale: string): SpeechLanguage {
  return locale === "zh-CN" ? "zh-CN" : "en";
}

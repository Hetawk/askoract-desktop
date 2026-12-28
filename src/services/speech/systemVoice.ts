import type { SpeechLanguage } from "../speechLanguage";

export interface SystemVoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const LANG_PREFIX: Record<SpeechLanguage, string> = { en: "en", "zh-CN": "zh", fr: "fr" };

/** Natural voices shipped with macOS, Windows and Chrome/Linux, best first. */
const PREFERRED: Record<SpeechLanguage, string[]> = {
  en: ["ava", "samantha", "allison", "zoe", "aria", "jenny", "karen", "daniel", "alex", "google us english", "zira", "david"],
  "zh-CN": ["tingting", "ting-ting", "xiaoxiao", "yunxi", "lili", "meijia", "sinji", "huihui", "kangkang", "google 普通话", "普通话"],
  fr: ["amelie", "amélie", "thomas", "denise", "audrey", "google français", "hortense"],
};

/** Novelty and character voices: never chosen automatically. */
const NOVELTY =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|wobble|good news|jester|junior|organ|superstar|trinoids|whisper|zarvox|deranged|hysterical|pipe organ|ralph|kathy|fred|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

function score(voice: SystemVoiceLike, language: SpeechLanguage): number {
  const name = voice.name.toLowerCase();
  const rank = PREFERRED[language].findIndex((preferred) => name.includes(preferred));
  let total = rank >= 0 ? 1000 - rank * 10 : 0;
  if (/premium|enhanced|natural|neural/.test(name)) total += 200;
  if (voice.localService) total += 20;
  if (voice.default) total += 5;
  // Mainland Mandarin before other Chinese variants when Chinese is chosen.
  if (language === "zh-CN" && /^zh[-_](cn|hans)/i.test(voice.lang)) total += 50;
  return total;
}

/**
 * The best installed system voice for a language, chosen the same way every
 * time. Returns null when none fits, so the caller can say so; it never
 * falls back to a voice in another language or to a novelty voice.
 */
export function pickSystemVoice<T extends SystemVoiceLike>(
  voices: readonly T[],
  language: SpeechLanguage,
): T | null {
  const candidates = voices.filter(
    (voice) =>
      voice.lang.toLowerCase().startsWith(LANG_PREFIX[language]) && !NOVELTY.test(voice.name),
  );
  if (candidates.length === 0) {
    return null;
  }
  return [...candidates].sort(
    (a, b) => score(b, language) - score(a, language) || a.name.localeCompare(b.name),
  )[0];
}

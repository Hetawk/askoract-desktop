import {
  DEFAULT_WAKE_PHRASE,
  DEFAULT_WAKE_PHRASE_NORMALIZED,
  resolveWakePhrase,
} from "../config/wake";

export type WakeSpeechAvailability = "available" | "unsupported";

export type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionResultEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isWakeSpeechAvailable(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function wakeSpeechAvailability(): WakeSpeechAvailability {
  return isWakeSpeechAvailable() ? "available" : "unsupported";
}

export function normalizeForWakeMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DEFAULT_WAKE_VARIANTS = [
  "hey askoract",
  "hey ask or act",
  "hey ask o react",
  "hey ask react",
  "hey ask o act",
  "hey ask correct",
  "hey ask for act",
  "hey ask our act",
  "hey ask a act",
  "hey ask all act",
  "hey as correct",
  "hey escoract",
  "hey oscar act",
  // Real ggml-tiny mishearings of "Hey AskOrAct" (mirrors voice/filter.rs).
  "hey ox odds",
  "hey acts art",
  "he acts art",
  "hey ask a rat",
  "hey ask rat",
  "hey ax or act",
  "a askoract",
  "a ask or act",
  "hi askoract",
  "hi ask or act",
  "ok askoract",
  "ok ask or act",
  "okay askoract",
  "okay ask or act",
];

export function transcriptContainsWakePhrase(
  transcript: string,
  phrase: string = resolveWakePhrase(),
): boolean {
  const haystack = normalizeForWakeMatch(transcript);
  if (!haystack) {
    return false;
  }
  const needle = normalizeForWakeMatch(phrase) || DEFAULT_WAKE_PHRASE_NORMALIZED;
  if (haystack.includes(needle)) {
    return true;
  }
  if (needle === DEFAULT_WAKE_PHRASE_NORMALIZED) {
    // Word-bounded so "the acts art" does not match "he acts art".
    const padded = ` ${haystack} `;
    return DEFAULT_WAKE_VARIANTS.some((variant) => padded.includes(` ${variant} `));
  }
  return false;
}

export type WakePhraseListenerOptions = {
  phrase?: string;
  lang?: string;
  onWake: () => void;
  onError?: (message: string) => void;
  onStatus?: (listening: boolean) => void;
};

/**
 * Continuous Web Speech listener that fires once when the wake phrase is heard.
 * Used while the session is idle (not during Whisper capture).
 *
 * Browser: Chromium/Edge/Safari typically support this; Firefox often does not.
 * Tauri: depends on the WebView (WebView2 / WKWebView). When unsupported, the
 * UI falls back to an accessible manual “Talk” control.
 */
export class WakePhraseListener {
  private recognition: SpeechRecognitionLike | null = null;
  private running = false;
  private shouldRun = false;
  private readonly phrase: string;
  private readonly lang: string;
  private readonly onWake: () => void;
  private readonly onError?: (message: string) => void;
  private readonly onStatus?: (listening: boolean) => void;

  constructor(options: WakePhraseListenerOptions) {
    this.phrase = options.phrase ?? resolveWakePhrase();
    this.lang = options.lang ?? (typeof navigator !== "undefined" ? navigator.language : "en-US");
    this.onWake = options.onWake;
    this.onError = options.onError;
    this.onStatus = options.onStatus;
  }

  get active(): boolean {
    return this.running;
  }

  get wakePhrase(): string {
    return this.phrase || DEFAULT_WAKE_PHRASE;
  }

  start(): boolean {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      this.onStatus?.(false);
      return false;
    }
    this.shouldRun = true;
    if (this.running) {
      return true;
    }
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = this.lang || "en-US";
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let heard = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        heard += event.results[i][0]?.transcript ?? "";
      }
      if (transcriptContainsWakePhrase(heard, this.phrase)) {
        this.stop();
        this.onWake();
      }
    };

    recognition.onerror = (event) => {
      const code = event.error ?? "unknown";
      if (code === "aborted" || code === "no-speech") {
        return;
      }
      if (code === "not-allowed") {
        this.shouldRun = false;
        this.running = false;
        this.onStatus?.(false);
        this.onError?.(
          "Microphone permission is required to hear the wake phrase. Use Talk as a fallback.",
        );
        return;
      }
      // Web Speech needs a network engine; persistent network failures should not
      // spin forever (common in Tauri WebView2). Talk remains the fallback.
      if (code === "network" || code === "service-not-allowed") {
        this.shouldRun = false;
        this.running = false;
        this.onStatus?.(false);
        this.onError?.(
          `Wake listening unavailable (${code}). Use Talk, or the desktop app local Whisper wake.`,
        );
        return;
      }
      // Transient engine errors: keep armed intent; UI status is not driven by flaps.
      this.onError?.(`Wake listening paused (${code}). Use Talk if needed.`);
    };

    recognition.onend = () => {
      this.running = false;
      if (this.shouldRun) {
        // Web Speech engines pause continuous sessions frequently. Do NOT report
        // onStatus(false) here — that thrash made the UI flip between
        // “listening for wake” and “paused” every few hundred ms. Stay armed
        // while we restart.
        window.setTimeout(() => {
          if (this.shouldRun && !this.running) {
            this.start();
          }
        }, 250);
        return;
      }
      this.onStatus?.(false);
    };

    this.recognition = recognition;
    try {
      recognition.start();
      this.running = true;
      this.onStatus?.(true);
      return true;
    } catch {
      this.running = false;
      this.onStatus?.(false);
      this.onError?.("Wake-phrase listening could not start. Use Talk as a fallback.");
      return false;
    }
  }

  stop(): void {
    this.shouldRun = false;
    const recognition = this.recognition;
    this.recognition = null;
    if (!recognition) {
      this.running = false;
      this.onStatus?.(false);
      return;
    }
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try {
      recognition.abort();
    } catch {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
    this.running = false;
    this.onStatus?.(false);
  }
}

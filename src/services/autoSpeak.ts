/** Local preference: speak recommend-only replies aloud when they arrive. */

export const AUTO_SPEAK_STORAGE_KEY = "askoract.desktop.autoSpeak";
/** Ambient-assistant default: read new responses without a click. */
export const DEFAULT_AUTO_SPEAK = true;

export function readStoredAutoSpeak(): boolean {
  if (typeof localStorage === "undefined") {
    return DEFAULT_AUTO_SPEAK;
  }
  try {
    const stored = localStorage.getItem(AUTO_SPEAK_STORAGE_KEY);
    if (stored === null) {
      return DEFAULT_AUTO_SPEAK;
    }
    if (stored === "0" || stored === "false") {
      return false;
    }
    if (stored === "1" || stored === "true") {
      return true;
    }
    return DEFAULT_AUTO_SPEAK;
  } catch {
    return DEFAULT_AUTO_SPEAK;
  }
}

export function persistAutoSpeak(enabled: boolean): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore quota / private-mode failures; in-memory choice still applies.
  }
}

export function isSpeechSynthesisAvailable(
  win: Window & typeof globalThis = window,
): boolean {
  return (
    typeof win !== "undefined" &&
    "speechSynthesis" in win &&
    typeof win.SpeechSynthesisUtterance !== "undefined"
  );
}

import { createI18n } from "vue-i18n";
import type { AgentUiStatus } from "../types/agentStatus";
import type { CameraQualityLevel, CameraSessionState } from "../types/camera";
import type { VoiceMode } from "../types/voice";
import {
  MIN_TRANSCRIPT_CHARS,
  MIN_TRANSCRIPT_WORDS,
  type TranscriptValidationCode,
} from "../services/transcriptValidation";
import { isModelReasonCode } from "../services/modelErrors";
import { en, type MessageSchema } from "./locales/en";
import { zhCN } from "./locales/zh-CN";

export const LOCALE_STORAGE_KEY = "askoract.desktop.locale";
export const SUPPORTED_LOCALES = ["en", "zh-CN"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const messages = {
  en,
  "zh-CN": zhCN,
} as const satisfies Record<AppLocale, MessageSchema>;

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return value === "en" || value === "zh-CN";
}

/** Prefer saved preference, then browser language, else English. */
export function detectInitialLocale(
  stored: string | null | undefined = readStoredLocale(),
  browserLang: string | undefined = typeof navigator !== "undefined"
    ? navigator.language
    : undefined,
): AppLocale {
  if (isAppLocale(stored)) {
    return stored;
  }
  if (browserLang?.toLowerCase().startsWith("zh")) {
    return "zh-CN";
  }
  return "en";
}

export function readStoredLocale(): string | null {
  if (typeof localStorage === "undefined") {
    return null;
  }
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistLocale(locale: AppLocale): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore quota / private-mode failures; in-memory locale still works.
  }
}

export function createAppI18n(locale: AppLocale = detectInitialLocale()) {
  return createI18n<[MessageSchema], AppLocale>({
    legacy: false,
    locale,
    fallbackLocale: "en",
    messages,
  });
}

export type AppI18n = ReturnType<typeof createAppI18n>;

type TranslateFn = {
  (key: string): string;
  (key: string, values: Record<string, unknown>): string;
};

export function agentStatusLabel(
  t: TranslateFn,
  status: AgentUiStatus,
  wakePhrase: string,
  voiceMode: VoiceMode = "wake",
  followUpListening = false,
): string {
  switch (status) {
    case "listening":
      return followUpListening ? t("agent.followUp") : t("agent.listening");
    case "processing_speech":
      return t("agent.processingSpeech");
    case "figuring_out":
      return t("agent.figuringOut");
    case "researching":
      return t("agent.researching");
    case "responding":
      return t("agent.responding");
    case "unavailable":
      return t("agent.unavailable");
    default:
      if (voiceMode === "direct") {
        return t("agent.pressTalk");
      }
      return t("agent.sayWake", { phrase: wakePhrase.trim() || "Hey Acuract" });
  }
}

export function validationReasonMessage(
  t: TranslateFn,
  code: TranscriptValidationCode,
): string {
  switch (code) {
    case "empty":
      return t("validation.empty");
    case "noise":
      return t("validation.noise");
    case "too_short":
      return t("validation.tooShort", {
        words: MIN_TRANSCRIPT_WORDS,
        chars: MIN_TRANSCRIPT_CHARS,
      });
  }
}

export function cameraStateLabel(
  t: TranslateFn,
  state: CameraSessionState,
): string {
  return t(`camera.state.${state}`);
}

export function cameraQualityLabel(
  t: TranslateFn,
  level: CameraQualityLevel,
): string {
  return t(`camera.quality.${level}`);
}

export type CameraErrorCode =
  | "denied"
  | "notFound"
  | "inUse"
  | "overconstrained"
  | "security"
  | "unavailable"
  | "generic";

export function cameraErrorMessage(
  t: TranslateFn,
  code: CameraErrorCode,
): string {
  return t(`camera.errors.${code}`);
}

export function cameraShortErrorMessage(
  t: TranslateFn,
  code: CameraErrorCode,
): string {
  return t(`camera.shortErrors.${code}`);
}

/**
 * Localized "could not install/download" text with the real reason (stable
 * error code + short safe detail such as `503 huggingface.co`).
 */
export function modelFailureMessage(
  t: TranslateFn,
  kind: "install" | "download",
  failure?: { code?: string; detail?: string } | null,
): string {
  const generic = t(kind === "install" ? "errors.modelInstallFailed" : "errors.modelDownloadFailed");
  if (!isModelReasonCode(failure?.code)) {
    return generic;
  }
  const reason = t(`errors.modelReason.${failure.code}`);
  const base = t(
    kind === "install" ? "errors.modelInstallFailedWhy" : "errors.modelDownloadFailedWhy",
    { reason },
  );
  const detail = failure.detail?.trim();
  return detail ? `${base} ${t("errors.modelReasonDetail", { detail })}` : base;
}

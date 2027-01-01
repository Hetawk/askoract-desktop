/** A model id from the local API's list, or "configured" for the external endpoint. */
export type ChatModel = string;
const MODEL_ID = /^[A-Za-z0-9._-]{1,60}$/;
export type SpeechInputModel = "whisper-tiny" | "whisper-base-spark";
/** "auto" = best available engine (see services/speech/engines.ts). */
export type SpeechOutputEngine = "auto" | "system" | "kokoro-spark";

export const DEFAULT_CHAT_MODEL: ChatModel = "qwen3-8b";
export const DEFAULT_SPEECH_INPUT_MODEL: SpeechInputModel = "whisper-tiny";
export const DEFAULT_SPEECH_OUTPUT_ENGINE: SpeechOutputEngine = "auto";
export const CHAT_MODEL_STORAGE_KEY = "askoract.desktop.chatModel";
export const SPEECH_INPUT_MODEL_STORAGE_KEY = "askoract.desktop.speechInputModel";
export const SPEECH_OUTPUT_ENGINE_STORAGE_KEY =
  "askoract.desktop.speechOutputEngine";
export const SPEECH_OUTPUT_VOICE_STORAGE_KEY =
  "askoract.desktop.speechOutputVoice";
export const SYSTEM_SPEECH_VOICE_STORAGE_KEY =
  "askoract.desktop.systemSpeechVoice";

export type SparkVoice = {
  id: string;
  language: string;
};

function readStorage(key: string): string | null {
  if (typeof localStorage === "undefined") {
    return null;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function persistStorage(key: string, value: string): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep the in-memory preference if browser storage is unavailable.
  }
}

export function readStoredChatModel(): ChatModel {
  const value = readStorage(CHAT_MODEL_STORAGE_KEY);
  return value && MODEL_ID.test(value) ? value : DEFAULT_CHAT_MODEL;
}

/** True once the user has picked a model; until then the API's default applies. */
export function hasStoredChatModel(): boolean {
  return readStorage(CHAT_MODEL_STORAGE_KEY) !== null;
}

export function persistChatModel(value: ChatModel): void {
  persistStorage(CHAT_MODEL_STORAGE_KEY, value);
}

export function readStoredSpeechInputModel(): SpeechInputModel {
  return readStorage(SPEECH_INPUT_MODEL_STORAGE_KEY) === "whisper-base-spark"
    ? "whisper-base-spark"
    : DEFAULT_SPEECH_INPUT_MODEL;
}

export function persistSpeechInputModel(value: SpeechInputModel): void {
  persistStorage(SPEECH_INPUT_MODEL_STORAGE_KEY, value);
}

export function readStoredSpeechOutputEngine(): SpeechOutputEngine {
  const stored = readStorage(SPEECH_OUTPUT_ENGINE_STORAGE_KEY);
  return stored === "kokoro-spark" || stored === "system"
    ? stored
    : DEFAULT_SPEECH_OUTPUT_ENGINE;
}

export function persistSpeechOutputEngine(value: SpeechOutputEngine): void {
  persistStorage(SPEECH_OUTPUT_ENGINE_STORAGE_KEY, value);
}

export function readStoredSpeechOutputVoice(): string {
  return readStorage(SPEECH_OUTPUT_VOICE_STORAGE_KEY) ?? "af_heart";
}

export function persistSpeechOutputVoice(value: string): void {
  persistStorage(SPEECH_OUTPUT_VOICE_STORAGE_KEY, value);
}

export function readStoredSystemSpeechVoice(): string {
  return readStorage(SYSTEM_SPEECH_VOICE_STORAGE_KEY) ?? "";
}

export function persistSystemSpeechVoice(value: string): void {
  persistStorage(SYSTEM_SPEECH_VOICE_STORAGE_KEY, value);
}

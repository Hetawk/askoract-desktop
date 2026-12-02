export type VoiceSessionState =
  | "checking_model"
  | "model_missing"
  | "installing_model"
  | "idle"
  | "requesting"
  | "listening"
  | "transcribing"
  | "error"
  | "unavailable";

export type WakeEngineKind = "local-whisper" | "web-speech" | "unavailable";

export type WakeEngineState =
  | "listening"
  | "paused"
  | "active_turn"
  | "unavailable"
  | "stopped";

export interface VoiceUpdate {
  state: VoiceSessionState;
  text?: string;
  errorCode?: string;
  progress?: number;
  wakeTriggered?: boolean;
  turnEnded?: boolean;
  /** Interim text for the chunk still being spoken; replaced by the final chunk. */
  partial?: boolean;
}

export interface VoiceLevelUpdate {
  level: number;
  speechActive: boolean;
  deviceName: string;
  wakeState: WakeEngineState;
  errorCode?: string;
}

export interface AudioDiagnostics {
  micAvailable: boolean;
  micDeviceName: string | null;
  micError: string | null;
  modelInstalled: boolean;
  modelFilename: string;
  wakeEngine: WakeEngineKind;
  wakeState: string;
  lastError: string | null;
}

export interface TranscriptEntry {
  id: string;
  text: string;
}

/** Decoded-but-not-woken speech while waiting for the wake phrase (already phantom-filtered). */
export interface VoiceHeardEvent {
  text: string;
}

/**
 * How a turn starts: `wake` listens hands-free for the wake phrase;
 * `direct` is push-to-talk (Talk starts listening immediately, no idle wake decoding).
 */
export type VoiceMode = "wake" | "direct";

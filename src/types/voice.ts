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

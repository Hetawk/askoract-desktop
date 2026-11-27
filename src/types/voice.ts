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

export interface VoiceUpdate {
  state: VoiceSessionState;
  text?: string;
  errorCode?: string;
  progress?: number;
}

export interface TranscriptEntry {
  id: string;
  text: string;
}

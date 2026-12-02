import type { VoiceSessionState } from "./voice";

/**
 * Coarse agent UI status for the conversation chrome.
 * Discrete and stable — not tied to Web Speech engine restart flaps.
 */
export type AgentUiStatus =
  | "ready"
  | "listening"
  | "thinking"
  | "responding"
  | "unavailable";

export type AgentUiStatusInput = {
  voiceState: VoiceSessionState;
  feedbackLoading: boolean;
  assistantSpeaking: boolean;
  wakeUnavailable?: boolean;
};

/**
 * Map low-level session flags to a single clinician-facing status.
 * Ready always means the wake prompt — never “listening for wake” vs “paused”.
 * Localized labels are resolved in the UI via i18n (`agentStatusLabel`).
 */
export function resolveAgentUiStatus(input: AgentUiStatusInput): AgentUiStatus {
  const { voiceState, feedbackLoading, assistantSpeaking, wakeUnavailable } = input;

  if (
    voiceState === "error" ||
    voiceState === "unavailable" ||
    voiceState === "model_missing" ||
    wakeUnavailable
  ) {
    return "unavailable";
  }

  if (assistantSpeaking) {
    return "responding";
  }

  if (
    feedbackLoading ||
    voiceState === "transcribing" ||
    voiceState === "requesting" ||
    voiceState === "checking_model" ||
    voiceState === "installing_model"
  ) {
    return "thinking";
  }

  if (voiceState === "listening") {
    return "listening";
  }

  return "ready";
}

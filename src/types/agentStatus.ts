import type { VoiceSessionState } from "./voice";

/**
 * Clinician-facing attention states — never a blank “busy” while work is underway.
 */
export type AgentUiStatus =
  | "ready"
  | "listening"
  | "processing_speech"
  | "figuring_out"
  | "researching"
  | "responding"
  | "unavailable";

/** Escalate feedback chrome after this many ms of `/v1/feedback` in flight. */
export const FEEDBACK_RESEARCHING_AFTER_MS = 4_000;

export type AgentUiStatusInput = {
  voiceState: VoiceSessionState;
  feedbackLoading: boolean;
  /** Elapsed ms since the current feedback request started (0 if idle). */
  feedbackElapsedMs?: number;
  assistantSpeaking: boolean;
  wakeUnavailable?: boolean;
};

/**
 * Map low-level session flags to a single attention status with named stages.
 * Localized labels are resolved in the UI via i18n (`agentStatusLabel`).
 */
export function resolveAgentUiStatus(input: AgentUiStatusInput): AgentUiStatus {
  const {
    voiceState,
    feedbackLoading,
    feedbackElapsedMs = 0,
    assistantSpeaking,
    wakeUnavailable,
  } = input;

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

  if (feedbackLoading) {
    return feedbackElapsedMs >= FEEDBACK_RESEARCHING_AFTER_MS
      ? "researching"
      : "figuring_out";
  }

  if (voiceState === "transcribing") {
    return "processing_speech";
  }

  if (
    voiceState === "requesting" ||
    voiceState === "checking_model" ||
    voiceState === "installing_model"
  ) {
    return "processing_speech";
  }

  if (voiceState === "listening") {
    return "listening";
  }

  return "ready";
}

export function isBusyAttentionStatus(status: AgentUiStatus): boolean {
  return (
    status === "processing_speech" ||
    status === "figuring_out" ||
    status === "researching" ||
    status === "responding"
  );
}

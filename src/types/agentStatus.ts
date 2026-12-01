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
  wakePhrase: string;
};

export type ResolvedAgentUiStatus = {
  status: AgentUiStatus;
  /** Short badge / status-line copy. */
  label: string;
};

/**
 * Map low-level session flags to a single clinician-facing status.
 * Ready always shows the wake prompt — never “listening for wake” vs “paused”.
 */
export function resolveAgentUiStatus(input: AgentUiStatusInput): ResolvedAgentUiStatus {
  const { voiceState, feedbackLoading, assistantSpeaking, wakePhrase } = input;

  if (
    voiceState === "error" ||
    voiceState === "unavailable"
  ) {
    return { status: "unavailable", label: "Unavailable" };
  }

  if (assistantSpeaking) {
    return { status: "responding", label: "Responding…" };
  }

  if (
    feedbackLoading ||
    voiceState === "transcribing" ||
    voiceState === "requesting" ||
    voiceState === "checking_model" ||
    voiceState === "installing_model"
  ) {
    return { status: "thinking", label: "Thinking…" };
  }

  if (voiceState === "listening") {
    return { status: "listening", label: "Listening…" };
  }

  const phrase = wakePhrase.trim() || "Hey AskOrAct";
  return { status: "ready", label: `Say ${phrase}` };
}

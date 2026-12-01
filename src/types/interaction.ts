/**
 * Clinician-facing turn phases for the conversation demo.
 * Distinct from low-level VoiceSessionState (mic/model plumbing).
 */
export type TurnPhase =
  | "ready"
  | "listening"
  | "processing"
  | "review"
  | "awaiting_feedback"
  | "feedback_ready"
  | "unavailable";

export const TURN_PHASE_LABELS: Record<TurnPhase, string> = {
  ready: "Ready",
  listening: "Listening",
  processing: "Processing",
  review: "Review transcript",
  awaiting_feedback: "Getting feedback",
  feedback_ready: "Feedback ready",
  unavailable: "Unavailable",
};

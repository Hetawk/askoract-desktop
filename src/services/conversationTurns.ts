/**
 * Multi-turn conversation helpers for AskOrAct Desktop voice UX.
 *
 * After a completed feedback response, wake mode enters a short Follow-up
 * window so the next utterance does not require “Hey AskOrAct” again.
 * Empty re-wakes must never re-submit the previous draft.
 */

export type ConversationTurn = {
  id: string;
  userText: string;
  feedback: string;
  model: string;
};

/** UI-facing follow-up window; Rust idle timeout should be in the same range. */
export const FOLLOW_UP_WINDOW_MS = 22_000;

/** Only speech heard in the current turn may auto-request feedback. */
export function shouldAutoRequestFeedback(turnSegmentCount: number): boolean {
  return turnSegmentCount > 0;
}

export function buildArchivedTurn(input: {
  id: string;
  userText: string;
  feedback: string;
  model: string;
}): ConversationTurn | null {
  const userText = input.userText.trim();
  const feedback = input.feedback.trim();
  if (!userText || !feedback) {
    return null;
  }
  return {
    id: input.id,
    userText,
    feedback,
    model: input.model.trim(),
  };
}

/**
 * Whether an ended capture with no new speech should silently return to wake
 * (follow-up idle) instead of showing “No speech heard”.
 */
export function isSilentFollowUpIdleEnd(
  followUpListening: boolean,
  turnSegmentCount: number,
): boolean {
  return followUpListening && turnSegmentCount === 0;
}

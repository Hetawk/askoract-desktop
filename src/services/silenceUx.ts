/**
 * Silence / no-response UX for AskOrAct Desktop.
 *
 * Wake-wait stays silent forever (no chimes). Follow-up gets one soft
 * check-in at ~halfway, then returns to wake. Idle timers freeze while
 * TTS / feedback / queue work is underway.
 */

import { FOLLOW_UP_WINDOW_MS } from "./conversationTurns";

/** Mid-turn end-of-speech silence (separate from follow-up idle). */
export const MID_TURN_SILENCE_MS = 2_800;

/** One soft check-in halfway through the follow-up window. */
export const FOLLOW_UP_CHECKIN_MS = Math.floor(FOLLOW_UP_WINDOW_MS / 2);

/** How long soft check-in / no-speech status stays visible. */
export const SILENCE_HINT_VISIBLE_MS = 6_000;

export type SilenceOutcome =
  | "mid_turn_no_speech"
  | "follow_up_idle"
  | "none";

/**
 * Empty capture end: mid-turn → “didn't catch that”; follow-up → gentle wake.
 * Never invent a fake /v1/feedback turn.
 */
export function resolveEmptyCaptureSilence(opts: {
  followUpListening: boolean;
  turnSegmentCount: number;
}): SilenceOutcome {
  if (opts.turnSegmentCount > 0) {
    return "none";
  }
  if (opts.followUpListening) {
    return "follow_up_idle";
  }
  return "mid_turn_no_speech";
}

/** Freeze idle/silence clocks while the agent is busy or a queue is waiting. */
export function shouldFreezeIdleTimers(opts: {
  assistantSpeaking: boolean;
  feedbackLoading: boolean;
  queuedCount: number;
  voiceBusy?: boolean;
}): boolean {
  return (
    opts.assistantSpeaking ||
    opts.feedbackLoading ||
    opts.queuedCount > 0 ||
    Boolean(opts.voiceBusy)
  );
}

/** Schedule the single follow-up soft check-in once per reply cycle. */
export function shouldOfferFollowUpCheckIn(opts: {
  followUpListening: boolean;
  alreadyOffered: boolean;
  frozen: boolean;
}): boolean {
  return opts.followUpListening && !opts.alreadyOffered && !opts.frozen;
}

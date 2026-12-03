// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  FOLLOW_UP_CHECKIN_MS,
  MID_TURN_SILENCE_MS,
  resolveEmptyCaptureSilence,
  shouldFreezeIdleTimers,
  shouldOfferFollowUpCheckIn,
} from "./silenceUx";
import { FOLLOW_UP_WINDOW_MS } from "./conversationTurns";

describe("silenceUx", () => {
  it("keeps mid-turn silence shorter than follow-up idle", () => {
    expect(MID_TURN_SILENCE_MS).toBeLessThan(FOLLOW_UP_CHECKIN_MS);
    expect(FOLLOW_UP_CHECKIN_MS).toBeLessThan(FOLLOW_UP_WINDOW_MS);
  });

  it("flags mid-turn empty capture as no speech (not a fake turn)", () => {
    expect(
      resolveEmptyCaptureSilence({
        followUpListening: false,
        turnSegmentCount: 0,
      }),
    ).toBe("mid_turn_no_speech");
  });

  it("treats empty follow-up timeout as a gentle idle return", () => {
    expect(
      resolveEmptyCaptureSilence({
        followUpListening: true,
        turnSegmentCount: 0,
      }),
    ).toBe("follow_up_idle");
  });

  it("freezes idle timers while speaking, feedback, or queue is active", () => {
    expect(
      shouldFreezeIdleTimers({
        assistantSpeaking: true,
        feedbackLoading: false,
        queuedCount: 0,
      }),
    ).toBe(true);
    expect(
      shouldFreezeIdleTimers({
        assistantSpeaking: false,
        feedbackLoading: true,
        queuedCount: 0,
      }),
    ).toBe(true);
    expect(
      shouldFreezeIdleTimers({
        assistantSpeaking: false,
        feedbackLoading: false,
        queuedCount: 1,
      }),
    ).toBe(true);
    expect(
      shouldFreezeIdleTimers({
        assistantSpeaking: false,
        feedbackLoading: false,
        queuedCount: 0,
      }),
    ).toBe(false);
  });

  it("offers one follow-up check-in only when listening and not frozen", () => {
    expect(
      shouldOfferFollowUpCheckIn({
        followUpListening: true,
        alreadyOffered: false,
        frozen: false,
      }),
    ).toBe(true);
    expect(
      shouldOfferFollowUpCheckIn({
        followUpListening: true,
        alreadyOffered: true,
        frozen: false,
      }),
    ).toBe(false);
    expect(
      shouldOfferFollowUpCheckIn({
        followUpListening: true,
        alreadyOffered: false,
        frozen: true,
      }),
    ).toBe(false);
  });
});

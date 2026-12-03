// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  buildArchivedTurn,
  isSilentFollowUpIdleEnd,
  shouldAutoRequestFeedback,
} from "./conversationTurns";

describe("conversationTurns", () => {
  it("only auto-requests feedback when the current turn heard speech", () => {
    expect(shouldAutoRequestFeedback(0)).toBe(false);
    expect(shouldAutoRequestFeedback(1)).toBe(true);
  });

  it("archives a completed Q&A pair and rejects empty halves", () => {
    expect(
      buildArchivedTurn({
        id: "t1",
        userText: " What is happening now? ",
        feedback: " Escalate to bedside. ",
        model: "qwen",
        mode: "wake",
        createdAt: 1_700_000_000_000,
      }),
    ).toEqual({
      id: "t1",
      userText: "What is happening now?",
      feedback: "Escalate to bedside.",
      model: "qwen",
      mode: "wake",
      createdAt: 1_700_000_000_000,
    });
    expect(
      buildArchivedTurn({
        id: "t2",
        userText: "",
        feedback: "Hello",
        model: "qwen",
      }),
    ).toBeNull();
  });

  it("treats empty follow-up timeout as a silent return to wake", () => {
    expect(isSilentFollowUpIdleEnd(true, 0)).toBe(true);
    expect(isSilentFollowUpIdleEnd(true, 1)).toBe(false);
    expect(isSilentFollowUpIdleEnd(false, 0)).toBe(false);
  });
});

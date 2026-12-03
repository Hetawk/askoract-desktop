// @vitest-environment node

import { describe, expect, it } from "vitest";
import { isConversationCloser } from "./conversationClose";

describe("conversationClose", () => {
  it("treats short thank-you closers as a graceful end", () => {
    expect(isConversationCloser("Thank you.")).toBe(true);
    expect(isConversationCloser("thanks")).toBe(true);
    expect(isConversationCloser("That's all")).toBe(true);
    expect(isConversationCloser("谢谢")).toBe(true);
  });

  it("does not close on real follow-up questions", () => {
    expect(isConversationCloser("Thank you, what should we ask next?")).toBe(
      false,
    );
    expect(isConversationCloser("Can we escalate this?")).toBe(false);
  });
});

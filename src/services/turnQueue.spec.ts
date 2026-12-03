// @vitest-environment node

import { describe, expect, it } from "vitest";
import { buildQueuedTurn, dequeueNextTurn, enqueueTurn } from "./turnQueue";

describe("turnQueue", () => {
  it("rejects empty queued text", () => {
    expect(
      buildQueuedTurn({ id: "1", text: "  ", source: "typed" }),
    ).toBeNull();
  });

  it("queues FIFO and dequeues the next turn", () => {
    const a = buildQueuedTurn({ id: "a", text: "First", source: "voice" })!;
    const b = buildQueuedTurn({ id: "b", text: "Second", source: "typed" })!;
    const queued = enqueueTurn(enqueueTurn([], a), b);
    expect(queued.map((t) => t.text)).toEqual(["First", "Second"]);
    const { next, rest } = dequeueNextTurn(queued);
    expect(next?.text).toBe("First");
    expect(rest.map((t) => t.text)).toEqual(["Second"]);
  });

  it("replaces a resubmitted id instead of duplicating", () => {
    const first = buildQueuedTurn({
      id: "same",
      text: "Old draft",
      source: "typed",
    })!;
    const updated = buildQueuedTurn({
      id: "same",
      text: "Updated draft",
      source: "typed",
    })!;
    const queued = enqueueTurn(enqueueTurn([], first), updated);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.text).toBe("Updated draft");
  });
});

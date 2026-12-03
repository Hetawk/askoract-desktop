/**
 * Queue extra user turns while a recommend-only feedback request is in flight.
 * Never silently drops speech/typed input during busy states.
 */

export type QueuedTurn = {
  id: string;
  text: string;
  source: "voice" | "typed";
  enqueuedAt: number;
};

export function buildQueuedTurn(input: {
  id: string;
  text: string;
  source: "voice" | "typed";
  enqueuedAt?: number;
}): QueuedTurn | null {
  const text = input.text.trim();
  if (!text) {
    return null;
  }
  return {
    id: input.id,
    text,
    source: input.source,
    enqueuedAt: input.enqueuedAt ?? Date.now(),
  };
}

/** Append, replacing an existing queued id if re-submitted. Cap length to avoid runaway growth. */
export function enqueueTurn(
  queue: QueuedTurn[],
  turn: QueuedTurn,
  max = 8,
): QueuedTurn[] {
  const withoutDup = queue.filter((item) => item.id !== turn.id);
  const next = [...withoutDup, turn];
  if (next.length <= max) {
    return next;
  }
  return next.slice(next.length - max);
}

export function dequeueNextTurn(queue: QueuedTurn[]): {
  next: QueuedTurn | null;
  rest: QueuedTurn[];
} {
  if (queue.length === 0) {
    return { next: null, rest: [] };
  }
  const [next, ...rest] = queue;
  return { next, rest };
}

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ oneShot: vi.fn() }));
vi.mock("./feedback", () => ({ requestDemoFeedback: mocks.oneShot }));

import { requestDemoFeedbackStreaming, takeStreamEvents } from "./feedbackStream";

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}
const done = { feedback: "Recommend asking.", model: "qwen3-8b", recommend_not_execute: true };

describe("streaming feedback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("parses whole events and keeps a partial one for later", () => {
    const { events, rest } = takeStreamEvents(`${sse("delta", { text: "a" })}event: del`);
    expect(events).toEqual([{ event: "delta", data: { text: "a" } }]);
    expect(rest).toBe("event: del");
  });

  it("shows text as it arrives, even when an event is split across chunks", async () => {
    const first = sse("delta", { text: "Recommend " });
    const second = sse("delta", { text: "asking." }) + sse("done", done);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        streamResponse([first.slice(0, 10), first.slice(10) + second.slice(0, 20), second.slice(20)]),
      ),
    );
    const seen: string[] = [];
    const result = await requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", (t) => seen.push(t));
    expect(seen).toEqual(["Recommend ", "Recommend asking."]);
    expect(result).toEqual({ feedback: "Recommend asking.", model: "qwen3-8b" });
    expect(mocks.oneShot).not.toHaveBeenCalled();
  });

  it("falls back to the one-shot route when the API cannot stream", async () => {
    mocks.oneShot.mockResolvedValue({ feedback: "ok", model: "qwen3-8b" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));
    await requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", () => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", () => {});
    expect(mocks.oneShot).toHaveBeenCalledTimes(2);
  });

  it("raises the server's error and never returns a half reply", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        streamResponse([sse("delta", { text: "Rec" }), sse("error", { detail: "The Spark model is not reachable." })]),
      ),
    );
    await expect(
      requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", () => {}),
    ).rejects.toThrow("Spark model is not reachable");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(streamResponse([sse("delta", { text: "Rec" })])));
    await expect(
      requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", () => {}),
    ).rejects.toThrow("stopped before it was complete");
  });

  it("rejects a reply from a different model than the one selected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(streamResponse([sse("done", { ...done, model: "other" })])),
    );
    await expect(
      requestDemoFeedbackStreaming("Synthetic.", "qwen3-8b", () => {}),
    ).rejects.toThrow("selected model");
  });
});

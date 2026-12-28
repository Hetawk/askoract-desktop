import { requestDemoFeedback, type DemoFeedbackResult } from "./feedback";
import type { ChatModel } from "./modelPreferences";

const STREAM_URL = "http://127.0.0.1:8765/v1/feedback/stream";
const STREAM_TIMEOUT_MS = 100_000;

interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Parse complete server-sent events out of a text buffer; returns the rest. */
export function takeStreamEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  for (const block of blocks) {
    let event = "message";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    try {
      const parsed: unknown = JSON.parse(data);
      if (typeof parsed === "object" && parsed !== null) {
        events.push({ event, data: parsed as Record<string, unknown> });
      }
    } catch {
      // Ignore a malformed event; the final "done" decides the result.
    }
  }
  return { events, rest };
}

/**
 * Ask for a reply and show it as it is written. `onText` gets the text so far.
 * Falls back to the one-shot route when the API cannot stream.
 */
export async function requestDemoFeedbackStreaming(
  transcript: string,
  model: ChatModel,
  onText: (textSoFar: string) => void,
): Promise<DemoFeedbackResult> {
  let response: Response;
  try {
    response = await fetch(STREAM_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ transcript, confirmed_non_sensitive: true, model }),
      signal: AbortSignal.timeout(STREAM_TIMEOUT_MS),
    });
  } catch {
    return requestDemoFeedback(transcript, model);
  }
  if (!response.ok || !response.body) {
    // Older API, stdlib backend, or a request error: the one-shot route gives the exact message.
    return requestDemoFeedback(transcript, model);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const { events, rest } = takeStreamEvents(done ? `${buffer}\n\n` : buffer);
    buffer = rest;
    for (const item of events) {
      if (item.event === "delta" && typeof item.data.text === "string") {
        text += item.data.text;
        onText(text);
      } else if (item.event === "error") {
        throw new Error(
          typeof item.data.detail === "string"
            ? item.data.detail
            : "The feedback service returned an invalid response.",
        );
      } else if (item.event === "done") {
        const feedback = typeof item.data.feedback === "string" ? item.data.feedback : "";
        const reported = typeof item.data.model === "string" ? item.data.model : "";
        if (!feedback || item.data.recommend_not_execute !== true) {
          throw new Error("The feedback service returned an invalid response.");
        }
        if (model !== "configured" && reported !== model) {
          throw new Error(
            `The selected model was ${model}, but the local API reported ${reported}. Restart the AskOrAct API before retrying.`,
          );
        }
        return { feedback, model: reported };
      }
    }
    if (done) {
      throw new Error("The reply stopped before it was complete. Try again.");
    }
  }
}

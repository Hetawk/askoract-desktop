import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDemoApi, requestDemoFeedback } from "./feedback";

const compatibleHealth = {
  ok: true,
  clinical_readiness: false,
  feedback_model_selection_supported: true,
  feedback_model_status_supported: true,
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("feedback model routing", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not treat an older API as ready for model selection", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ ok: true, clinical_readiness: false }),
    );

    await expect(checkDemoApi()).resolves.toBe(false);
  });

  it("does not send a transcript to an API without model-selection support", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ok: true, clinical_readiness: false }),
    );

    await expect(
      requestDemoFeedback("Synthetic test only.", "qwen3-32b"),
    ).rejects.toThrow(/no transcript was sent/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8765/health");
  });

  it("sends the selected model and accepts only its matching response", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(compatibleHealth))
      .mockResolvedValueOnce(
        jsonResponse({ feedback: "Spark feedback.", model: "qwen3-32b" }),
      );

    await expect(
      requestDemoFeedback("Synthetic test only.", "qwen3-32b"),
    ).resolves.toEqual({ feedback: "Spark feedback.", model: "qwen3-32b" });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).model).toBe(
      "qwen3-32b",
    );
  });

  it("rejects a response from a different model", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(compatibleHealth))
      .mockResolvedValueOnce(
        jsonResponse({ feedback: "Unexpected feedback.", model: "qwen3.8-max" }),
      );

    await expect(
      requestDemoFeedback("Synthetic test only.", "qwen3-32b"),
    ).rejects.toThrow(/local API reported qwen3\.8-max/i);
  });
});

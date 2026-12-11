import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FORECAST_PATH,
  SEGMENTATION_PATH,
  ToolServiceError,
  requestDrugResponsePrediction,
  requestLesionSegmentation,
} from "./clinicalTools";

const UNAVAILABLE = {
  ok: false,
  available: false,
  task: "lesion_segmentation",
  model: null,
  model_configured: false,
  reason: "model_not_configured",
  message: "Model not configured.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("clinical tool service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the fail-closed payload from a 503 response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(UNAVAILABLE, 503));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestLesionSegmentation();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(SEGMENTATION_PATH),
      expect.objectContaining({ method: "POST" }),
    );
    expect(result.available).toBe(false);
    expect(result.reason).toBe("model_not_configured");
    expect(result.recommend_not_execute).toBe(true);
  });

  it("posts normalized forecast input", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ ...UNAVAILABLE, task: "drug_response_prediction" }, 503),
    );
    vi.stubGlobal("fetch", fetchMock);

    await requestDrugResponsePrediction({
      drugs: ["demo A", "demo B"],
      horizonDays: 30,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(FORECAST_PATH);
    expect(JSON.parse(String(init.body))).toEqual({
      drugs: ["demo A", "demo B"],
      horizon_days: 30,
    });
  });

  it("throws a typed error when the local service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(requestLesionSegmentation()).rejects.toBeInstanceOf(
      ToolServiceError,
    );
  });

  it("rejects an invalid payload instead of showing a fake result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ available: false }, 503)),
    );

    await expect(requestLesionSegmentation()).rejects.toBeInstanceOf(
      ToolServiceError,
    );
  });
});
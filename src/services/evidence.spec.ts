import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EvidenceError,
  fetchEvidenceSources,
  lookupEvidence,
} from "./evidence";

const REGISTRY = {
  ok: true,
  available: false,
  task: "evidence_sources",
  reason: "evidence_dataset_not_configured",
  message: "Not connected.",
  groups: [
    { id: "clinical_guidelines", label: "Clinical guidance", sources: [] },
    { id: "medication", label: "Medication sources", sources: [] },
    { id: "datasets", label: "Datasets", sources: [] },
  ],
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("evidence service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the empty source registry", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(REGISTRY)));

    const registry = await fetchEvidenceSources();

    expect(registry.available).toBe(false);
    expect(registry.groups).toHaveLength(3);
  });

  it("returns an empty lookup payload when datasets are missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            ok: true,
            available: false,
            task: "evidence_lookup",
            reason: "evidence_dataset_not_configured",
            sources: [],
            message: "Not connected.",
            recommend_not_execute: true,
            clinical_readiness: false,
          },
          503,
        ),
      ),
    );

    const result = await lookupEvidence("demo", ["demo A"]);

    expect(result.available).toBe(false);
    expect(result.sources).toEqual([]);
  });

  it("throws when the evidence service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(fetchEvidenceSources()).rejects.toBeInstanceOf(EvidenceError);
  });
});
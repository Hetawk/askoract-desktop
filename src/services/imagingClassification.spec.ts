import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ClassificationError,
  fetchClassificationTasks,
  requestImageClassification,
} from "./imagingClassification";

const CATALOG = {
  ok: true,
  available: false,
  task: "image_classification",
  reason: "classification_model_not_configured",
  tasks: [
    {
      id: "lung_ct",
      label: "Chest CT lung tumour subtype",
      modality: "CT",
      labels: ["adenocarcinoma", "normal"],
      dataset: "ccts",
      available: false,
    },
  ],
  message: "not connected",
  recommend_not_execute: true,
  clinical_readiness: false,
};

const UNAVAILABLE = {
  ok: true,
  available: false,
  task: "lung_ct",
  task_label: "Chest CT lung tumour subtype",
  modality: "CT",
  reason: "classification_model_not_configured",
  model_version: null,
  predictions: [],
  top_k: [],
  message: "not connected",
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("imaging classification service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the task catalog", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(CATALOG)));
    const result = await fetchClassificationTasks();
    expect(result.tasks[0].id).toBe("lung_ct");
  });

  it("returns the fail-closed classification payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(UNAVAILABLE, 503));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestImageClassification(
      "lung_ct",
      "data:image/png;base64,aW1hZ2U=",
    );

    expect(result.available).toBe(false);
    expect(result.predictions).toEqual([]);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      task: "lung_ct",
      image: { mime_type: "image/png", data_base64: "aW1hZ2U=" },
    });
  });

  it("throws for an invalid data URL", async () => {
    await expect(
      requestImageClassification("lung_ct", "not-a-data-url"),
    ).rejects.toBeInstanceOf(ClassificationError);
  });

  it("throws when the API is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(fetchClassificationTasks()).rejects.toBeInstanceOf(
      ClassificationError,
    );
  });
});
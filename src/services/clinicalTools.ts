const API_BASE_URL = "http://127.0.0.1:8765";

/** Structured fail-closed response from the local imaging/forecast tools. */
export interface ToolAvailability {
  ok: boolean;
  available: boolean;
  task: string;
  model: string | null;
  model_configured: boolean;
  reason: string;
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export type SegmentationSource = "demo" | "camera" | "upload";

export interface SegmentationInput {
  source?: SegmentationSource;
  /** Optional demo frame; the current UI sends no pixels. */
  imageBase64?: string;
  mimeType?: string;
}

export interface ForecastInput {
  drugs: string[];
  horizonDays: number;
}

export const SEGMENTATION_PATH = "/v1/imaging/segmentation";
export const FORECAST_PATH = "/v1/forecast/drug-response";

export class ToolServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolServiceError";
  }
}

function isToolAvailability(value: unknown): value is ToolAvailability {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.available === "boolean" &&
    typeof record.task === "string" &&
    typeof record.reason === "string" &&
    typeof record.message === "string" &&
    record.recommend_not_execute === true &&
    record.clinical_readiness === false
  );
}

async function postTool(
  path: string,
  body: unknown,
): Promise<ToolAvailability> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ToolServiceError("tool_service_unreachable");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ToolServiceError("tool_service_invalid_response");
  }

  if (response.status !== 200 && response.status !== 503) {
    throw new ToolServiceError(`tool_request_failed:${response.status}`);
  }
  if (!isToolAvailability(payload)) {
    throw new ToolServiceError("tool_service_invalid_response");
  }
  return payload;
}

export function requestLesionSegmentation(
  input: SegmentationInput = {},
): Promise<ToolAvailability> {
  return postTool(SEGMENTATION_PATH, {
    source: input.source ?? "demo",
    ...(input.imageBase64 ? { image_base64: input.imageBase64 } : {}),
    ...(input.mimeType ? { mime_type: input.mimeType } : {}),
  });
}

export function requestDrugResponsePrediction(
  input: ForecastInput,
): Promise<ToolAvailability> {
  return postTool(FORECAST_PATH, {
    drugs: input.drugs,
    horizon_days: input.horizonDays,
  });
}
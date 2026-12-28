/** Client for the local API's recommend-only picture description route. */

export interface VisionStatus {
  configured: boolean;
  reachable: boolean;
  model: string;
}

export interface PictureDescription {
  description: string;
  model: string;
}

const API_BASE_URL = "http://127.0.0.1:8765";
const DESCRIBE_TIMEOUT_MS = 100_000;
export const NO_VISION_MODEL = "no_vision_model";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Null when the API cannot say (offline or too old). */
export async function fetchVisionStatus(): Promise<VisionStatus | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/vision/status`, {
      signal: AbortSignal.timeout(5_000),
    });
    const payload: unknown = response.ok ? await response.json() : null;
    if (!isRecord(payload)) {
      return null;
    }
    return {
      configured: payload.configured === true,
      reachable: payload.reachable === true,
      model: typeof payload.model === "string" ? payload.model : "",
    };
  } catch {
    return null;
  }
}

/** Split a data URL from the camera into what the API expects. */
export function splitPictureDataUrl(
  dataUrl: string,
): { mimeType: string; base64: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  return match ? { mimeType: match[1], base64: match[2] } : null;
}

/**
 * Ask our own vision model to describe one picture the user chose to send.
 * Throws Error(NO_VISION_MODEL) when no model is running; nothing is invented.
 */
export async function requestPictureDescription(
  dataUrl: string,
  question: string,
  language: "en" | "zh-CN",
): Promise<PictureDescription> {
  const picture = splitPictureDataUrl(dataUrl);
  if (!picture) {
    throw new Error("invalid_picture");
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/vision/describe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_base64: picture.base64,
        mime_type: picture.mimeType,
        question: question.trim() || null,
        language,
        confirmed_non_sensitive: true,
      }),
      signal: AbortSignal.timeout(DESCRIBE_TIMEOUT_MS),
    });
  } catch {
    throw new Error(NO_VISION_MODEL);
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (response.status === 503) {
    throw new Error(NO_VISION_MODEL);
  }
  if (
    !response.ok ||
    !isRecord(payload) ||
    typeof payload.description !== "string" ||
    !payload.description.trim() ||
    payload.recommend_not_execute !== true
  ) {
    throw new Error("vision_failed");
  }
  return {
    description: payload.description.trim(),
    model: typeof payload.model === "string" ? payload.model : "",
  };
}

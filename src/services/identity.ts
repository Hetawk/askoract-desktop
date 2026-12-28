const API_BASE_URL = "http://127.0.0.1:8765";

/**
 * Camera frames stay in local memory (see AGENTS.md). Keep this false until a
 * face-recognition path has been approved and the core API serves the route.
 */
export const IDENTITY_UPLOAD_ENABLED = false;

export interface IdentityResult {
  ok: boolean;
  available: boolean;
  task: string;
  reason: string;
  identity: null;
  patient: null;
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export class IdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdentityError";
  }
}

function splitDataUrl(dataUrl: string): { base64: string; mimeType: string } | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) {
    return null;
  }
  const header = dataUrl.slice(0, comma);
  const mimeType = header.startsWith("data:")
    ? header.slice(5, header.indexOf(";"))
    : "image/png";
  return { base64: dataUrl.slice(comma + 1), mimeType };
}

export async function requestIdentityVerification(
  dataUrl: string,
): Promise<IdentityResult> {
  const payload = splitDataUrl(dataUrl);
  if (!payload) {
    throw new IdentityError("identity_invalid_image");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/identity/recognize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: {
          mime_type: payload.mimeType,
          data_base64: payload.base64,
        },
      }),
    });
  } catch {
    throw new IdentityError("identity_service_unreachable");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new IdentityError("identity_service_invalid_response");
  }

  if (response.status !== 503 && response.status !== 200) {
    throw new IdentityError("identity_service_invalid_response");
  }
  const record = body as Record<string, unknown>;
  if (typeof record !== "object" || record === null || typeof record.available !== "boolean") {
    throw new IdentityError("identity_service_invalid_response");
  }
  return body as IdentityResult;
}
const API_BASE_URL = "http://127.0.0.1:8765";

export type ClassificationTaskId =
  | "lung_ct"
  | "skin"
  | "histopathology"
  | "oct"
  | "endoscopy"
  | "chest_xray";

export interface ClassificationTask {
  id: ClassificationTaskId;
  label: string;
  modality: string;
  labels: string[];
  dataset: string;
  available: boolean;
}

export interface ClassificationTaskCatalog {
  ok: boolean;
  available: boolean;
  task: string;
  reason: string;
  tasks: ClassificationTask[];
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export interface ClassificationPrediction {
  label: string;
  label_zh?: string;
  probability: number;
}

export interface ClassificationResult {
  ok: boolean;
  available: boolean;
  task: ClassificationTaskId;
  task_label?: string;
  modality?: string;
  reason: string;
  model_version: string | null;
  predictions: ClassificationPrediction[];
  top_k: ClassificationPrediction[];
  message: string;
  limitations?: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export class ClassificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClassificationError";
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

export async function fetchClassificationTasks(): Promise<ClassificationTaskCatalog> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/imaging/classification/tasks`, {
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ClassificationError("classification_service_unreachable");
  }
  if (!response.ok) {
    throw new ClassificationError("classification_service_invalid_response");
  }
  try {
    return (await response.json()) as ClassificationTaskCatalog;
  } catch {
    throw new ClassificationError("classification_service_invalid_response");
  }
}

export async function requestImageClassification(
  task: ClassificationTaskId,
  dataUrl: string,
): Promise<ClassificationResult> {
  const payload = splitDataUrl(dataUrl);
  if (!payload) {
    throw new ClassificationError("classification_invalid_image");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/imaging/classification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task,
        image: {
          mime_type: payload.mimeType,
          data_base64: payload.base64,
        },
      }),
    });
  } catch {
    throw new ClassificationError("classification_service_unreachable");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ClassificationError("classification_service_invalid_response");
  }

  if (response.status !== 503 && response.status !== 200) {
    throw new ClassificationError("classification_service_invalid_response");
  }
  const record = body as Record<string, unknown>;
  if (
    typeof record !== "object" ||
    record === null ||
    typeof record.available !== "boolean" ||
    !Array.isArray(record.predictions)
  ) {
    throw new ClassificationError("classification_service_invalid_response");
  }
  return body as ClassificationResult;
}
const API_BASE_URL = "http://127.0.0.1:8765";

export interface CaseImageInput {
  mimeType: string;
  dataBase64: string;
  fileName?: string;
}

export interface CasePdfInput {
  dataBase64: string;
  fileName?: string;
}

export interface CaseIntakeInput {
  reportText: string;
  hasImaging: boolean;
  image?: CaseImageInput;
  reportPdf?: CasePdfInput;
}

export interface CaseIntakeResult {
  ok: boolean;
  accepted: boolean;
  stored: boolean;
  task: string;
  has_imaging: boolean;
  has_report_pdf: boolean;
  needs_clinician_review: boolean;
  analysis_available: boolean;
  reason: string;
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export type CaseIntakeErrorCode =
  | "case_service_unreachable"
  | "case_service_invalid_response"
  | "case_request_rejected";

export class CaseIntakeError extends Error {
  readonly code: CaseIntakeErrorCode;

  constructor(code: CaseIntakeErrorCode) {
    super(code);
    this.name = "CaseIntakeError";
    this.code = code;
  }
}

function isCaseIntakeResult(value: unknown): value is CaseIntakeResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.accepted === "boolean" &&
    typeof record.stored === "boolean" &&
    typeof record.has_imaging === "boolean" &&
    typeof record.has_report_pdf === "boolean" &&
    typeof record.needs_clinician_review === "boolean" &&
    typeof record.analysis_available === "boolean" &&
    typeof record.reason === "string" &&
    record.recommend_not_execute === true &&
    record.clinical_readiness === false
  );
}

export async function submitCaseIntake(
  input: CaseIntakeInput,
): Promise<CaseIntakeResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/cases/intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        report_text: input.reportText,
        has_imaging: input.hasImaging,
        ...(input.image
          ? {
              image: {
                mime_type: input.image.mimeType,
                data_base64: input.image.dataBase64,
                ...(input.image.fileName
                  ? { file_name: input.image.fileName }
                  : {}),
              },
            }
          : {}),
        ...(input.reportPdf
          ? {
              report_pdf: {
                mime_type: "application/pdf",
                data_base64: input.reportPdf.dataBase64,
                ...(input.reportPdf.fileName
                  ? { file_name: input.reportPdf.fileName }
                  : {}),
              },
            }
          : {}),
      }),
    });
  } catch {
    throw new CaseIntakeError("case_service_unreachable");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CaseIntakeError("case_service_invalid_response");
  }

  if (response.status !== 202 && response.status !== 200) {
    throw new CaseIntakeError("case_request_rejected");
  }
  if (!isCaseIntakeResult(payload)) {
    throw new CaseIntakeError("case_service_invalid_response");
  }
  return payload;
}
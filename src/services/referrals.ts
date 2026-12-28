const API_BASE_URL = "http://127.0.0.1:8765";

export interface OnDutyDoctor {
  name: string;
  title: string;
  room: string;
  hours: string;
}

export interface OnDutyDepartment {
  id: string;
  name: string;
  doctors: OnDutyDoctor[];
}

export interface OnDutyRoster {
  ok: boolean;
  demo: boolean;
  note: string;
  departments: OnDutyDepartment[];
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export interface TriageDepartment {
  id: string;
  name: string;
}

export interface TriageSuggestion {
  ok: boolean;
  triage_required: boolean;
  urgent: boolean;
  department: TriageDepartment | null;
  doctors: OnDutyDoctor[];
  matched_terms: string[];
  rule_id: string;
  reason: string;
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export type ReferralErrorCode =
  | "referral_service_unreachable"
  | "referral_service_invalid_response"
  | "referral_roster_unavailable";

export class ReferralError extends Error {
  readonly code: ReferralErrorCode;

  constructor(code: ReferralErrorCode) {
    super(code);
    this.name = "ReferralError";
    this.code = code;
  }
}

function isTriageSuggestion(value: unknown): value is TriageSuggestion {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const department = record.department;
  return (
    typeof record.triage_required === "boolean" &&
    typeof record.urgent === "boolean" &&
    (department === null ||
      (typeof department === "object" &&
        department !== null &&
        typeof (department as Record<string, unknown>).id === "string" &&
        typeof (department as Record<string, unknown>).name === "string")) &&
    Array.isArray(record.matched_terms) &&
    typeof record.rule_id === "string" &&
    Array.isArray(record.doctors) &&
    typeof record.reason === "string" &&
    record.recommend_not_execute === true &&
    record.clinical_readiness === false
  );
}

function isRoster(value: unknown): value is OnDutyRoster {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record.demo === true &&
    Array.isArray(record.departments) &&
    record.recommend_not_execute === true &&
    record.clinical_readiness === false
  );
}

export async function requestTriageSuggestion(
  reportText: string,
): Promise<TriageSuggestion> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/referrals/suggest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report_text: reportText }),
    });
  } catch {
    throw new ReferralError("referral_service_unreachable");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ReferralError("referral_service_invalid_response");
  }
  if (!response.ok || !isTriageSuggestion(payload)) {
    throw new ReferralError("referral_service_invalid_response");
  }
  return payload;
}

export async function fetchOnDutyRoster(): Promise<OnDutyRoster> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/referrals/on-duty`, {
      method: "GET",
    });
  } catch {
    throw new ReferralError("referral_service_unreachable");
  }
  if (response.status === 503) {
    throw new ReferralError("referral_roster_unavailable");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ReferralError("referral_service_invalid_response");
  }
  if (!response.ok || !isRoster(payload)) {
    throw new ReferralError("referral_service_invalid_response");
  }
  return payload;
}
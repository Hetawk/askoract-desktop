const API_BASE_URL = "http://127.0.0.1:8765";

export interface EvidenceSource {
  id: string;
  title: string;
  url?: string;
  snippet?: string;
  kind?: string;
}

export interface EvidenceSourceGroup {
  id: string;
  label: string;
  sources: EvidenceSource[];
}

export interface EvidenceRegistry {
  ok: boolean;
  available: boolean;
  task: string;
  reason: string;
  message: string;
  groups: EvidenceSourceGroup[];
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export interface EvidenceLookupResult {
  ok: boolean;
  available: boolean;
  task: string;
  reason: string;
  sources: EvidenceSource[];
  message: string;
  recommend_not_execute: boolean;
  clinical_readiness: boolean;
}

export class EvidenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvidenceError";
  }
}

function isRegistry(value: unknown): value is EvidenceRegistry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.available === "boolean" &&
    Array.isArray(record.groups) &&
    record.recommend_not_execute === true &&
    record.clinical_readiness === false
  );
}

export async function fetchEvidenceSources(): Promise<EvidenceRegistry> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/evidence/sources`, {
      method: "GET",
    });
  } catch {
    throw new EvidenceError("evidence_service_unreachable");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new EvidenceError("evidence_service_invalid_response");
  }
  if (!response.ok || !isRegistry(payload)) {
    throw new EvidenceError("evidence_service_invalid_response");
  }
  return payload;
}

export async function lookupEvidence(
  query: string,
  drugs: string[] = [],
): Promise<EvidenceLookupResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/evidence/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, drugs }),
    });
  } catch {
    throw new EvidenceError("evidence_service_unreachable");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new EvidenceError("evidence_service_invalid_response");
  }
  if (response.status !== 503 && response.status !== 200) {
    throw new EvidenceError("evidence_service_invalid_response");
  }
  const record = payload as Record<string, unknown>;
  if (typeof record !== "object" || record === null || !Array.isArray(record.sources)) {
    throw new EvidenceError("evidence_service_invalid_response");
  }
  return payload as EvidenceLookupResult;
}
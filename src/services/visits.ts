/** Client for kiosk visits on the local API (loopback only). */
import type { KioskAnswers } from "./kioskFlow";
import { normaliseDocumentNumber } from "./identityDocument";

const API = "http://127.0.0.1:8765";
export type VisitStatus = "waiting" | "called" | "in_consultation" | "done";
export const VISIT_STATUSES: VisitStatus[] = ["waiting", "called", "in_consultation", "done"];

export interface IssuedVisit {
  visitNumber: string;
  visitDate: string;
  token: string;
  displayName: string;
}

export interface QueueVisit {
  visitId: string;
  visitNumber: string;
  path: "hospital" | "referral";
  visitType: "first" | "followup" | null;
  status: VisitStatus;
  problem: string;
  documentAnswer: string | null;
  imagingAnswer: string | null;
  createdAt: string;
  displayName: string;
  familyName: string;
  givenName: string;
  birthDate: string | null;
  documentType: string;
  documentMasked: string;
  handoffStatus: string;
}

export class VisitError extends Error {}

async function call(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new VisitError("unreachable");
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail =
      typeof payload === "object" && payload !== null && "detail" in payload
        ? String((payload as { detail: unknown }).detail)
        : "";
    throw new VisitError(response.status === 404 ? "not_found" : detail || "failed");
  }
  return payload;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function parseQueueVisit(raw: unknown): QueueVisit | null {
  if (typeof raw !== "object" || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const status = VISIT_STATUSES.find((item) => item === row.status);
  if (!text(row.visit_id) || !text(row.visit_number) || !status) return null;
  const handoff = row.handoff as Record<string, unknown> | undefined;
  return {
    visitId: text(row.visit_id),
    visitNumber: text(row.visit_number),
    path: row.path === "referral" ? "referral" : "hospital",
    visitType: row.visit_type === "first" || row.visit_type === "followup" ? row.visit_type : null,
    status,
    problem: text(row.problem),
    documentAnswer: text(row.document_answer) || null,
    imagingAnswer: text(row.imaging_answer) || null,
    createdAt: text(row.created_at),
    displayName: text(row.display_name),
    familyName: text(row.family_name),
    givenName: text(row.given_name),
    birthDate: text(row.birth_date) || null,
    documentType: text(row.document_type) || "not_provided",
    documentMasked: text(row.document_masked),
    handoffStatus: text(handoff?.status),
  };
}

/** Finish a check-in: the API issues today's next number and queues the visit. */
export async function createVisit(answers: KioskAnswers, language: "en" | "zh-CN"): Promise<IssuedVisit> {
  const payload = (await call("/v1/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      confirmed_test_data: true,
      path: answers.path,
      visit_type: answers.visitType,
      problem: answers.problem.trim(),
      document_answer: answers.document,
      imaging_answer: answers.imaging,
      language,
      identity: {
        family_name: answers.familyName.trim(),
        given_name: answers.givenName.trim(),
        birth_date: answers.birthDate || null,
        document_type: answers.documentType ?? "not_provided",
        document_number:
          answers.documentType && answers.documentType !== "not_provided"
            ? normaliseDocumentNumber(answers.documentNumber)
            : null,
        document_country: answers.documentCountry.trim() || null,
      },
    }),
  })) as Record<string, unknown>;
  if (!text(payload?.visit_number) || !text(payload?.token)) {
    throw new VisitError("failed");
  }
  return {
    visitNumber: text(payload.visit_number),
    visitDate: text(payload.visit_date),
    token: text(payload.token),
    displayName: text(payload.display_name),
  };
}

export async function fetchTodayVisits(): Promise<QueueVisit[]> {
  const payload = (await call("/v1/visits/today")) as { visits?: unknown[] };
  return (payload?.visits ?? []).map(parseQueueVisit).filter((v): v is QueueVisit => v !== null);
}

/** Open one visit with its check-in and identity details (a logged read). */
export async function fetchVisitDetail(visitId: string): Promise<QueueVisit | null> {
  try {
    return parseQueueVisit(await call(`/v1/visits/${encodeURIComponent(visitId)}`));
  } catch (error) {
    if (error instanceof VisitError && error.message === "not_found") return null;
    throw error;
  }
}

export async function fetchVisitByToken(token: string): Promise<QueueVisit | null> {
  try {
    return parseQueueVisit(await call(`/v1/visits/by-token/${encodeURIComponent(token.trim())}`));
  } catch (error) {
    if (error instanceof VisitError && error.message === "not_found") return null;
    throw error;
  }
}

export async function setVisitStatus(visitId: string, status: VisitStatus): Promise<void> {
  await call(`/v1/visits/${encodeURIComponent(visitId)}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
}

export interface HandoffConnectorInfo {
  id: string;
  connected: boolean;
  needs: string[];
}

export async function fetchConnectors(): Promise<HandoffConnectorInfo[]> {
  const payload = (await call("/v1/handoff/connectors")) as { connectors?: unknown[] };
  return (payload?.connectors ?? []).flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const row = raw as Record<string, unknown>;
    return [
      {
        id: text(row.id),
        connected: row.connected === true,
        needs: Array.isArray(row.needs) ? row.needs.map(String) : [],
      },
    ];
  });
}

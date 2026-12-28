/**
 * Data export for hand-over and research: a versioned JSON structure with an
 * integrity checksum, and CSV. Local files only; nothing is sent anywhere.
 * The structure is documented in docs/REPORT-SCHEMA.md.
 */
import { APP_VERSION } from "./appVersion";
import { buildSessionReport, type SessionReport } from "./sessionReport";
import type { ConversationSession } from "./sessions";

export const EXPORT_SCHEMA = "askoract.session-export.v1";

export interface DataExportPayload {
  schema: typeof EXPORT_SCHEMA;
  exported_at: string;
  software_version: string;
  range: { from: string | null; to: string | null };
  session_count: number;
  recommend_not_execute: true;
  clinical_readiness: false;
  sessions: SessionReport[];
}

export interface DataExport extends DataExportPayload {
  integrity: { algorithm: "sha256"; canonical: "json-sorted-keys"; checksum: string };
}

/** Sessions that started on or between two local dates (YYYY-MM-DD); empty means open-ended. */
export function filterByDateRange(
  sessions: ConversationSession[],
  from: string,
  to: string,
): ConversationSession[] {
  const start = from ? new Date(`${from}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY;
  return sessions.filter((session) => session.startedAt >= start && session.startedAt <= end);
}

/** JSON with object keys sorted at every level, so the same data always gives the same text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildDataExport(
  sessions: ConversationSession[],
  notice: string,
  range: { from: string; to: string } = { from: "", to: "" },
  now: Date = new Date(),
): Promise<DataExport> {
  const payload: DataExportPayload = {
    schema: EXPORT_SCHEMA,
    exported_at: now.toISOString(),
    software_version: APP_VERSION,
    range: { from: range.from || null, to: range.to || null },
    session_count: sessions.length,
    recommend_not_execute: true,
    clinical_readiness: false,
    sessions: sessions.map((session) => buildSessionReport(session, notice)),
  };
  return {
    ...payload,
    integrity: {
      algorithm: "sha256",
      canonical: "json-sorted-keys",
      checksum: await sha256Hex(canonicalJson(payload)),
    },
  };
}

/** True when the file was not changed after it was exported. */
export async function verifyDataExport(exported: DataExport): Promise<boolean> {
  const { integrity, ...payload } = exported;
  return (
    integrity?.algorithm === "sha256" &&
    integrity.checksum === (await sha256Hex(canonicalJson(payload)))
  );
}

function csvCell(value: string | number): string {
  const text = String(value);
  // Quote everything that could break a row, and stop spreadsheet formulas.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One row per turn. Opens in any spreadsheet. */
export function sessionsToCsv(sessions: ConversationSession[]): string {
  const header = ["session_id", "session_started_at", "turn", "at", "mode", "model", "said", "recommended"];
  const rows = sessions.flatMap((session) =>
    session.turns.map((turn, index) => [
      session.id,
      new Date(session.startedAt).toISOString(),
      index + 1,
      new Date(turn.createdAt).toISOString(),
      turn.mode,
      turn.model,
      turn.userText,
      turn.feedback,
    ]),
  );
  // A byte-order mark makes spreadsheet apps read Chinese text correctly.
  return `\ufeff${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

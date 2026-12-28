/** A local record of what was printed or exported, and when. Kept on this device only. */
export type ExportKind = "print" | "pdf" | "html" | "json" | "csv";

export interface ExportLogEntry {
  sessionId: string;
  kind: ExportKind;
  at: number;
  /** Where the file went, when it was saved. Empty for a print. */
  target: string;
}

export const EXPORT_LOG_KEY = "askoract.desktop.exportLog";
const MAX_ENTRIES = 500;

export function readExportLog(): ExportLogEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(EXPORT_LOG_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter(
          (entry): entry is ExportLogEntry =>
            typeof entry === "object" &&
            entry !== null &&
            typeof entry.sessionId === "string" &&
            typeof entry.kind === "string" &&
            typeof entry.at === "number",
        )
      : [];
  } catch {
    return [];
  }
}

export function recordExport(entry: Omit<ExportLogEntry, "at">, now: number = Date.now()): ExportLogEntry[] {
  const next = [...readExportLog(), { ...entry, at: now }].slice(-MAX_ENTRIES);
  try {
    localStorage.setItem(EXPORT_LOG_KEY, JSON.stringify(next));
  } catch {
    // The export itself succeeded; a full storage only loses the record.
  }
  return next;
}

export function exportLogFor(sessionId: string): ExportLogEntry[] {
  return readExportLog()
    .filter((entry) => entry.sessionId === sessionId)
    .sort((a, b) => b.at - a.at);
}

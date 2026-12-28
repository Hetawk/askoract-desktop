// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import type { ConversationTurn } from "./conversationTurns";
import {
  EXPORT_SCHEMA,
  buildDataExport,
  canonicalJson,
  filterByDateRange,
  sessionsToCsv,
  verifyDataExport,
} from "./dataExport";
import { exportLogFor, readExportLog, recordExport } from "./exportLog";
import { groupTurnsIntoSessions } from "./sessions";

const turn = (id: string, at: string, userText: string, feedback: string): ConversationTurn => ({
  id,
  userText,
  feedback,
  model: "qwen3-8b",
  mode: "wake",
  createdAt: new Date(at).getTime(),
});
const sessions = groupTurnsIntoSessions([
  turn("turn-1", "2026-12-20T09:00:00", "Made-up: cough, three days", 'Recommend asking about "fever".'),
  turn("turn-2", "2026-12-28T09:00:00", "=SUM(A1) 虚构：头痛两天", "建议询问其他症状。"),
]);

describe("data export", () => {
  it("has a versioned structure and a checksum that detects any change", async () => {
    const exported = await buildDataExport(sessions, "Not a diagnosis.", { from: "", to: "" }, new Date("2026-12-28T10:00:00Z"));
    expect(exported.schema).toBe(EXPORT_SCHEMA);
    expect(exported.session_count).toBe(2);
    expect(exported.exported_at).toBe("2026-12-28T10:00:00.000Z");
    expect(exported.software_version).toMatch(/^\d+\.\d+\.\d+/);
    expect(exported.sessions[0].reviewed_by).toBeNull();
    expect(await verifyDataExport(exported)).toBe(true);
    const tampered = structuredClone(exported);
    tampered.sessions[0].turns[0].recommended = "Something else.";
    expect(await verifyDataExport(tampered)).toBe(false);
  });

  it("gives the same canonical text whatever the key order", () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
    expect(canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 })).toBe(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] }));
  });

  it("filters sessions by local date range, open-ended on either side", () => {
    expect(filterByDateRange(sessions, "2026-12-25", "")).toHaveLength(1);
    expect(filterByDateRange(sessions, "", "2026-12-20")).toHaveLength(1);
    expect(filterByDateRange(sessions, "2026-12-20", "2026-12-28")).toHaveLength(2);
    expect(filterByDateRange(sessions, "2027-01-01", "")).toHaveLength(0);
  });

  it("writes CSV that spreadsheets read correctly and safely", () => {
    const csv = sessionsToCsv(sessions);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Recommend asking about ""fever""."');
    expect(csv).toContain("'=SUM(A1) 虚构：头痛两天");
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(3);
  });
});

describe("export record", () => {
  beforeEach(() => localStorage.clear());

  it("remembers what was printed or exported per session, newest first", () => {
    recordExport({ sessionId: "s1", kind: "pdf", target: "/tmp/a.pdf" }, 1000);
    recordExport({ sessionId: "s2", kind: "print", target: "" }, 2000);
    recordExport({ sessionId: "s1", kind: "print", target: "" }, 3000);
    expect(exportLogFor("s1").map((entry) => entry.kind)).toEqual(["print", "pdf"]);
    expect(readExportLog()).toHaveLength(3);
  });

  it("survives damaged storage", () => {
    localStorage.setItem("askoract.desktop.exportLog", "{not json");
    expect(readExportLog()).toEqual([]);
    expect(recordExport({ sessionId: "s1", kind: "json", target: "x" })).toHaveLength(1);
  });
});

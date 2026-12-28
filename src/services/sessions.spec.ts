import { describe, expect, it } from "vitest";
import type { ConversationTurn } from "./conversationTurns";
import {
  REPORT_SCHEMA,
  buildSessionReport,
  reportFileName,
  reportToHtml,
  reportToJson,
} from "./sessionReport";
import { SESSION_GAP_MS, groupTurnsIntoSessions, searchSessions } from "./sessions";

const T0 = Date.UTC(2026, 11, 28, 9, 0);
const turn = (id: string, offsetMin: number, userText: string, feedback: string): ConversationTurn => ({
  id,
  userText,
  feedback,
  model: "qwen3-8b",
  mode: "wake",
  createdAt: T0 + offsetMin * 60_000,
});
const turns = [
  turn("turn-3", 120, "患者头痛两天，下一步怎么办？", "建议询问其他症状。"),
  turn("turn-1", 0, "Synthetic demo: mild cough for three days.", "Recommend asking about fever."),
  turn("turn-2", 10, "No fever reported.", "Recommend monitoring <b>closely</b>."),
];
const labels = {
  heading: "Session report",
  notice: "Recommend-only. Not a diagnosis.",
  started: "Started",
  ended: "Ended",
  turns: "Turns",
  models: "Models",
  said: "Said",
  recommended: "AskOrAct recommended",
  sessionId: "Session",
  reviewedBy: "Reviewed by",
  notReviewed: "Not yet reviewed",
};

describe("sessions", () => {
  it("groups turns by pauses, newest session first", () => {
    const sessions = groupTurnsIntoSessions(turns);
    expect(sessions.map((s) => s.turns.map((t) => t.id))).toEqual([
      ["turn-3"],
      ["turn-1", "turn-2"],
    ]);
    expect(sessions[1].title).toBe("Synthetic demo: mild cough for three days.");
    expect(sessions[1].endedAt - sessions[1].startedAt).toBe(10 * 60_000);
    expect(groupTurnsIntoSessions([])).toEqual([]);
    expect(groupTurnsIntoSessions(turns, 3 * SESSION_GAP_MS * 2)).toHaveLength(1);
  });

  it("shortens long titles by characters, including Chinese", () => {
    const long = turn("turn-9", 0, "头".repeat(80), "x");
    expect(Array.from(groupTurnsIntoSessions([long])[0].title)).toHaveLength(61);
  });

  it("searches what was said and what was recommended, in any language", () => {
    const sessions = groupTurnsIntoSessions(turns);
    expect(searchSessions(sessions, "FEVER")).toHaveLength(1);
    expect(searchSessions(sessions, "头痛")[0].id).toBe("turn-3");
    expect(searchSessions(sessions, "  ")).toHaveLength(2);
    expect(searchSessions(sessions, "nothing like this")).toEqual([]);
  });
});

describe("session report", () => {
  const session = groupTurnsIntoSessions(turns)[1];
  const report = buildSessionReport(session, labels.notice);

  it("records only what was said and recommended, marked recommend-only", () => {
    expect(report.schema).toBe(REPORT_SCHEMA);
    expect(report.turn_count).toBe(2);
    expect(report.models).toEqual(["qwen3-8b"]);
    expect(report.recommend_not_execute).toBe(true);
    expect(report.clinical_readiness).toBe(false);
    expect(report.turns[1]).toMatchObject({ index: 2, said: "No fever reported." });
    expect(JSON.parse(reportToJson(report))).toEqual(report);
  });

  it("renders a printable page with the notice and escaped text", () => {
    const html = reportToHtml(report, labels, "en");
    expect(html).toContain("Recommend-only. Not a diagnosis.");
    expect(html).toContain("&lt;b&gt;closely&lt;/b&gt;");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<b>closely</b>");
  });

  it("uses a file name that is safe on every system", () => {
    expect(reportFileName(report, "json")).toBe("askoract-session-2026-12-28-09-00.json");
    expect(reportFileName(report, "html")).toMatch(/^[a-z0-9.-]+\.html$/);
  });
});

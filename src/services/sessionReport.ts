import type { ConversationSession } from "./sessions";

export const REPORT_SCHEMA = "askoract.session-report.v1";

export interface SessionReport {
  schema: typeof REPORT_SCHEMA;
  session_id: string;
  title: string;
  started_at: string;
  ended_at: string;
  turn_count: number;
  models: string[];
  recommend_not_execute: true;
  clinical_readiness: false;
  notice: string;
  turns: Array<{
    index: number;
    at: string;
    mode: string;
    said: string;
    recommended: string;
    model: string;
  }>;
}

export interface ReportLabels {
  heading: string;
  notice: string;
  started: string;
  ended: string;
  turns: string;
  models: string;
  said: string;
  recommended: string;
}

/** Plain record of one session. Only what was said and recommended; nothing inferred. */
export function buildSessionReport(
  session: ConversationSession,
  notice: string,
): SessionReport {
  const models = [...new Set(session.turns.map((turn) => turn.model).filter(Boolean))];
  return {
    schema: REPORT_SCHEMA,
    session_id: session.id,
    title: session.title,
    started_at: new Date(session.startedAt).toISOString(),
    ended_at: new Date(session.endedAt).toISOString(),
    turn_count: session.turns.length,
    models,
    recommend_not_execute: true,
    clinical_readiness: false,
    notice,
    turns: session.turns.map((turn, index) => ({
      index: index + 1,
      at: new Date(turn.createdAt).toISOString(),
      mode: turn.mode,
      said: turn.userText,
      recommended: turn.feedback,
      model: turn.model,
    })),
  };
}

export function reportToJson(report: SessionReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function localTime(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** Self-contained printable page (no scripts, no outside files). */
export function reportToHtml(
  report: SessionReport,
  labels: ReportLabels,
  locale: string,
): string {
  const turns = report.turns
    .map(
      (turn) => `<section class="turn">
<p class="meta">${turn.index}. ${escapeHtml(localTime(turn.at, locale))}</p>
<h3>${escapeHtml(labels.said)}</h3><p>${escapeHtml(turn.said)}</p>
<h3>${escapeHtml(labels.recommended)}${turn.model ? ` · ${escapeHtml(turn.model)}` : ""}</h3><p>${escapeHtml(turn.recommended)}</p>
</section>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="${escapeHtml(locale)}"><head><meta charset="utf-8">
<title>${escapeHtml(labels.heading)} · ${escapeHtml(report.title)}</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;color:#0f172a;max-width:48rem;margin:2rem auto;padding:0 1.5rem}
h1{font-size:1.5rem;margin:0 0 .25rem}h3{font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:#155e75;margin:.75rem 0 .1rem}
p{margin:0;white-space:pre-wrap}.meta{color:#475569;font-size:.85rem}
.notice{border:1px solid #cbd5e1;border-radius:8px;padding:.6rem .8rem;margin:1rem 0;font-size:.9rem}
.turn{border-top:1px solid #e2e8f0;padding:.9rem 0;break-inside:avoid}
dl{display:grid;grid-template-columns:auto 1fr;gap:.15rem 1rem;margin:.5rem 0;font-size:.9rem}dt{color:#475569}dd{margin:0}
</style></head><body>
<h1>${escapeHtml(labels.heading)}</h1>
<p class="meta">${escapeHtml(report.title)}</p>
<dl>
<dt>${escapeHtml(labels.started)}</dt><dd>${escapeHtml(localTime(report.started_at, locale))}</dd>
<dt>${escapeHtml(labels.ended)}</dt><dd>${escapeHtml(localTime(report.ended_at, locale))}</dd>
<dt>${escapeHtml(labels.turns)}</dt><dd>${report.turn_count}</dd>
<dt>${escapeHtml(labels.models)}</dt><dd>${escapeHtml(report.models.join(", ") || "—")}</dd>
</dl>
<p class="notice">${escapeHtml(report.notice)}</p>
${turns}
</body></html>
`;
}

/** File name safe on macOS, Windows and Linux. */
export function reportFileName(report: SessionReport, extension: "json" | "html"): string {
  const stamp = report.started_at.slice(0, 16).replace(/[:T]/g, "-");
  return `askoract-session-${stamp}.${extension}`;
}

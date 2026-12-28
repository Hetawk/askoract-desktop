// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import { reviewRun } from "./fixtures";
import ReviewDesk from "./ReviewDesk.vue";

const cases = reviewRun.recommendations;

describe("synthetic recommendation review", () => {
  it("keeps contract labels, evidence references and the review boundary intact", () => {
    expect(reviewRun).toMatchObject({
      source_type: "fixture", recommend_not_execute: true, clinical_readiness: false,
    });
    expect(cases.map(row => row.action)).toEqual(["ask", "commit", "abstain", "escalate"]);
    expect(new Set(cases.map(row => row.case_id)).size).toBe(cases.length);
    for (const row of cases) {
      expect(row.awaiting_human_review && row.recommend_not_execute).toBe(true);
      if (row.action === "ask") expect(row.question_id).toBeTruthy();
      if (row.action === "commit") expect(row.target).toBe("routine");
      expect(row.evidence_ids.length).toBeGreaterThan(0);
      for (const id of row.evidence_ids) {
        expect(row.sources.filter(source => source.id === id)).toHaveLength(1);
      }
      expect(row.missing_evidence_ids).toEqual(Object.keys(row.missing));
    }
  });

  for (const locale of ["en", "zh-CN"] as const) {
    it(`shows the proposal before interaction and resolves each source in ${locale}`, async () => {
      const view = mountWithI18n(ReviewDesk, { locale });
      const entries = view.findAll("nav button");
      for (const [i, row] of cases.entries()) {
        if (i > 0) await entries[i].trigger("click");
        expect(entries[i].attributes("aria-current")).toBe("true");
        expect(view.get("#proposal").text()).toBe(row.proposal[locale]);
        expect(view.get("main").text()).toContain(row.rationale[locale]);
        expect(view.get("main").text()).toContain(locale === "en" ? "Awaiting human review" : "待人工审阅");
        for (const source of row.sources) expect(view.get("ol").text()).toContain(source.text[locale]);
        for (const gap of Object.values(row.missing)) expect(view.get("dl").text()).toContain(gap[locale]);
      }
      expect(view.find("form, textarea, input:not([type=checkbox]), video, audio").exists()).toBe(false);
      view.unmount();
    });
  }

  it("filters only cited turns and resets the filter, not bookmarks, when switching cases", async () => {
    const view = mountWithI18n(ReviewDesk);
    const bookmark = () => view.get("main button[aria-pressed]");
    const entries = view.findAll("nav button");
    await view.get("input").setValue(true);
    expect(view.findAll("li").map(row => row.text().slice(0, 2))).toEqual(["T2", "T3"]);
    await bookmark().trigger("click");
    await entries[1].trigger("click");
    expect(bookmark().attributes("aria-pressed")).toBe("false");
    expect(view.get("#proposal").text()).toMatch(/Candidate label/);
    await entries[0].trigger("click");
    expect(view.findAll("li")).toHaveLength(3);
    expect(bookmark().attributes("aria-pressed")).toBe("true");
    await bookmark().trigger("click");
    expect(bookmark().attributes("aria-pressed")).toBe("false");
    expect(view.text()).toContain("Awaiting human review");
    view.unmount();
  });
});

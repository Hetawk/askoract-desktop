// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), print: vi.fn() }));
vi.mock("../../services/reportExport", () => ({
  saveReportFileAs: mocks.save,
  printReport: mocks.print,
}));

import { mountWithI18n } from "../../i18n/testUtils";
import type { ConversationTurn } from "../../services/conversationTurns";
import SessionsView from "./SessionsView.vue";

const T0 = Date.UTC(2026, 11, 28, 9, 0);
const turn = (id: string, min: number, userText: string, feedback: string): ConversationTurn => ({
  id,
  userText,
  feedback,
  model: "qwen3-8b",
  mode: "wake",
  createdAt: T0 + min * 60_000,
});
const turns = [
  turn("turn-1", 0, "Synthetic demo: mild cough.", "Recommend asking about fever."),
  turn("turn-2", 200, "患者头痛两天。", "建议询问其他症状。"),
];

describe("sessions view", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows an honest empty state with no made-up sessions", () => {
    const wrapper = mountWithI18n(SessionsView, { props: { turns: [] } });
    expect(wrapper.get('[data-testid="sessions-empty"]').text()).toContain("No sessions yet");
    expect(wrapper.find('[data-testid="session-item"]').exists()).toBe(false);
  });

  it("lists sessions newest first and opens the newest report", () => {
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    const items = wrapper.findAll('[data-testid="session-item"]');
    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain("患者头痛两天。");
    expect(wrapper.get('[data-testid="session-report"]').text()).toContain("建议询问其他症状。");
    expect(wrapper.get('[data-testid="session-report"]').text()).toContain("not a diagnosis");
  });

  it("filters by search and says when nothing matches", async () => {
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    await wrapper.get('[data-testid="sessions-search"]').setValue("cough");
    expect(wrapper.findAll('[data-testid="session-item"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="session-report"]').text()).toContain("mild cough");
    await wrapper.get('[data-testid="sessions-search"]').setValue("zzz");
    expect(wrapper.get('[data-testid="sessions-no-match"]').text()).toContain("No session");
    expect(wrapper.find('[data-testid="session-report"]').exists()).toBe(false);
  });

  it("saves in the chosen format and names the file and folder", async () => {
    mocks.save.mockResolvedValue("/Users/demo/Documents/report.html");
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    await flushPromises();
    expect(mocks.save.mock.calls[0][0]).toMatch(/^askoract-session-.*\.html$/);
    expect(mocks.save.mock.calls[0][1]).toContain("<!doctype html>");
    expect(wrapper.get('[data-testid="report-saved"]').text()).toContain(
      "/Users/demo/Documents/report.html",
    );
    await wrapper.get('[data-testid="report-format"]').setValue("json");
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    await flushPromises();
    expect(mocks.save.mock.calls[1][0]).toMatch(/\.json$/);
    expect(JSON.parse(mocks.save.mock.calls[1][1]).recommend_not_execute).toBe(true);
  });

  it("never leaves a button press without a visible result", async () => {
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    const visible = () =>
      ["report-working", "report-saved", "report-cancelled", "report-printing", "report-error"].some(
        (id) => wrapper.find(`[data-testid="${id}"]`).exists(),
      );

    let finishSave: (value: string | null) => void = () => {};
    mocks.save.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    expect(wrapper.get('[data-testid="report-working"]').text()).toContain("choose where to save");
    finishSave(null);
    await flushPromises();
    expect(wrapper.get('[data-testid="report-cancelled"]').text()).toContain("Nothing was saved");

    mocks.save.mockRejectedValue(new Error("disk"));
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="report-error"]').text()).toContain("could not be saved");

    mocks.print.mockResolvedValue(undefined);
    await wrapper.get('[data-testid="report-print"]').trigger("click");
    await flushPromises();
    expect(mocks.print).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-testid="report-printing"]').text()).toContain("print dialog was opened");

    mocks.print.mockRejectedValue("print_failed");
    await wrapper.get('[data-testid="report-print"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="report-error"]').text()).toContain("could not be opened");
    expect(visible()).toBe(true);
  });
});

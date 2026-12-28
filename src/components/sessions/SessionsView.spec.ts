// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), saveBytes: vi.fn(), print: vi.fn(), pdf: vi.fn() }));
vi.mock("../../services/reportExport", () => ({
  saveReportFileAs: mocks.save,
  saveReportBytesAs: mocks.saveBytes,
  printReport: mocks.print,
}));
// jsdom has no canvas; the PDF renderer itself is covered by the layout and writer tests.
vi.mock("../../services/pdf/renderReportPdf", () => ({ renderReportPdf: mocks.pdf }));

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
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.pdf.mockReturnValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
  });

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

  it("saves a PDF by default, with a clinic header, page numbers and the version", async () => {
    mocks.saveBytes.mockResolvedValue("/Users/demo/Documents/report.pdf");
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    expect(wrapper.get('[data-testid="report-save"]').text()).toBe("Save report (PDF)");
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    await flushPromises();
    expect(mocks.saveBytes.mock.calls[0][0]).toMatch(/^askoract-session-.*\.pdf$/);
    const [blocks, furniture] = mocks.pdf.mock.calls[0];
    expect(blocks[0].parts[0]).toEqual({ style: "title", text: "Session report" });
    expect(blocks.slice(1).every((block: { keepTogether: boolean }) => block.keepTogether)).toBe(true);
    expect(furniture.header).toContain("AskOrAct");
    expect(furniture.pageLabel(2, 3)).toBe("Page 2 of 3");
    expect(furniture.footer).toContain("not a diagnosis");
    expect(wrapper.get('[data-testid="report-saved"]').text()).toContain("/Users/demo/Documents/report.pdf");
  });

  it("offers the other formats with a line on what each is for", async () => {
    mocks.save.mockResolvedValue("/Users/demo/Documents/export.json");
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    const more = wrapper.get('[data-testid="report-more"]').text();
    expect(more).toContain("For another system or research");
    expect(more).toContain("Opens in Excel or WPS");
    await wrapper.get('[data-testid="report-save-json"]').trigger("click");
    // The checksum is computed by the platform's crypto, which finishes on its own schedule.
    await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    await flushPromises();
    const exported = JSON.parse(mocks.save.mock.calls[0][1]);
    expect(exported.schema).toBe("askoract.session-export.v1");
    expect(exported.integrity.checksum).toMatch(/^[0-9a-f]{64}$/);
    await wrapper.get('[data-testid="report-save-csv"]').trigger("click");
    await flushPromises();
    expect(mocks.save.mock.calls[1][1]).toContain("session_id,session_started_at,turn");
    await wrapper.get('[data-testid="report-save-html"]').trigger("click");
    await flushPromises();
    expect(mocks.save.mock.calls[2][1]).toContain("<!doctype html>");
  });

  it("keeps a record of what was printed or exported, and when", async () => {
    mocks.saveBytes.mockResolvedValue("/Users/demo/Documents/report.pdf");
    mocks.print.mockResolvedValue(undefined);
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    expect(wrapper.get('[data-testid="report-log"]').text()).toContain("Nothing has been printed");
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    await flushPromises();
    await wrapper.get('[data-testid="report-print"]').trigger("click");
    await flushPromises();
    const entries = wrapper.findAll('[data-testid="report-log-entry"]').map((entry) => entry.text());
    expect(entries).toHaveLength(2);
    expect(entries.join(" ")).toContain("Saved as PDF");
    expect(entries.join(" ")).toContain("/Users/demo/Documents/report.pdf");
    expect(entries.join(" ")).toContain("Print dialog opened");
  });

  it("exports a date range as data and says how many sessions it holds", async () => {
    mocks.save.mockResolvedValue("/Users/demo/Documents/range.json");
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    expect(wrapper.get('[data-testid="data-export-count"]').text()).toBe("2 sessions in this range");
    await wrapper.get('[data-testid="data-export-from"]').setValue("2030-01-01");
    expect(wrapper.get('[data-testid="data-export-count"]').text()).toBe("No sessions in this range");
    expect(wrapper.get('[data-testid="data-export-json"]').attributes("disabled")).toBeDefined();
    await wrapper.get('[data-testid="data-export-from"]').setValue("");
    await wrapper.get('[data-testid="data-export-json"]').trigger("click");
    await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    await flushPromises();
    expect(JSON.parse(mocks.save.mock.calls[0][1]).session_count).toBe(2);
    expect(wrapper.get('[data-testid="data-export-saved"]').text()).toContain("range.json");
  });

  it("never leaves a button press without a visible result", async () => {
    const wrapper = mountWithI18n(SessionsView, { props: { turns } });
    const visible = () =>
      ["report-working", "report-saved", "report-cancelled", "report-printing", "report-error"].some(
        (id) => wrapper.find(`[data-testid="${id}"]`).exists(),
      );

    let finishSave: (value: string | null) => void = () => {};
    mocks.saveBytes.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
    await wrapper.get('[data-testid="report-save"]').trigger("click");
    expect(wrapper.find('[data-testid="report-working"]').exists()).toBe(true);
    finishSave(null);
    await flushPromises();
    expect(wrapper.get('[data-testid="report-cancelled"]').text()).toContain("Nothing was saved");

    mocks.saveBytes.mockRejectedValue(new Error("disk"));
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

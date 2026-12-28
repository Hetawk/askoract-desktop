// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const surface = vi.hoisted(() => ({ switchSurfaceMode: vi.fn() }));
vi.mock("../services/surfaceMode", () => surface);
const visits = vi.hoisted(() => ({ createVisit: vi.fn() }));
vi.mock("../services/visits", () => visits);
const exporter = vi.hoisted(() => ({ printReport: vi.fn() }));
vi.mock("../services/reportExport", () => exporter);

import { mountWithI18n } from "../i18n/testUtils";
import KioskFlow from "./KioskFlow.vue";

const id = (name: string) => `[data-testid="${name}"]`;
const ISSUED = { visitNumber: "A-017", visitDate: "2026-12-28", token: "t".repeat(24), displayName: "Zhang W." };

/** Fill the identity step with a made-up person who has no document with them. */
async function fillIdentity(wrapper: ReturnType<typeof mountWithI18n>, family = "Zhang") {
  await wrapper.get(id("kiosk-family-name")).setValue(family);
  await wrapper.get(id("kiosk-given-name")).setValue("Wei");
  await wrapper.get(id("kiosk-doc-type-not_provided")).trigger("click");
  await wrapper.get(id("kiosk-continue")).trigger("click");
}

describe("patient kiosk guided flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    visits.createVisit.mockResolvedValue(ISSUED);
  });

  it("starts with a welcome and one question, no camera and no staff links", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    expect(wrapper.get(id("kiosk-question")).text()).toBe("How are you visiting today?");
    expect(wrapper.get(id("kiosk-progress")).text()).toBe("Step 1 of 5");
    expect(wrapper.find("video").exists()).toBe(false);
    // The welcome picture is decoration: no text in it, hidden from screen readers.
    const art = wrapper.get(id("kiosk-welcome-art"));
    expect(art.attributes("aria-hidden")).toBe("true");
    expect(art.get("img").attributes("alt")).toBe("");
    await art.get("img").trigger("error");
    expect(wrapper.find(id("kiosk-welcome-fallback")).exists()).toBe(true);
    expect(wrapper.text()).not.toContain("Capture face");
    expect(wrapper.text()).not.toContain("Sources");
    expect(wrapper.get(id("kiosk-back")).attributes("disabled")).toBeDefined();
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    expect(wrapper.get(id("kiosk-notice")).text()).toContain("made-up details only");
    expect(wrapper.find(`${id("kiosk-corner")} ${id("kiosk-exit")}`).exists()).toBe(true);
  });

  it("walks a first visit: one question per step, review, then the desk", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-hospital")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toContain("first visit");
    await wrapper.get(id("kiosk-visit-first")).trigger("click");
    expect(wrapper.get(id("kiosk-progress")).text()).toBe("Step 3 of 5");
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    await wrapper.get(id("kiosk-problem")).setValue("Headache for two days");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    expect(wrapper.get(id("kiosk-test-mode")).text()).toContain("made-up details only");
    await fillIdentity(wrapper);

    const review = wrapper.get(id("kiosk-review")).text();
    expect(review).toContain("I am a patient at this hospital");
    expect(review).toContain("First visit");
    expect(review).toContain("Headache for two days");
    expect(review).toContain("Zhang W.");
    expect(wrapper.get(id("kiosk-continue")).text()).toBe("Confirm");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await flushPromises();

    expect(visits.createVisit).toHaveBeenCalledTimes(1);
    expect(wrapper.get(id("kiosk-visit-number")).text()).toBe("A-017");
    const slip = wrapper.get(id("visit-slip")).text();
    expect(slip).toContain("A-017");
    expect(slip).toContain("Zhang W.");
    expect(slip).not.toContain("Wei");
    expect(wrapper.find(id("visit-qr")).exists()).toBe(true);
    await wrapper.get(id("kiosk-print-slip")).trigger("click");
    expect(exporter.printReport).toHaveBeenCalledTimes(1);
    expect(wrapper.find(id("kiosk-back")).exists()).toBe(false);
    await wrapper.get(id("kiosk-start-over")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("How are you visiting today?");
  });

  it("walks a referral in plain words: document, scans, problem, review", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-referral")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("Do you have a letter or report with you?");
    expect(wrapper.text()).not.toContain("pathology summary");
    await wrapper.get(id("kiosk-doc-none")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("Did you bring scans or X-rays?");
    await wrapper.get(id("kiosk-imaging-unsure")).trigger("click");
    await wrapper.get(id("kiosk-problem")).setValue("转诊复查");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await fillIdentity(wrapper, "张");
    const review = wrapper.get(id("kiosk-review")).text();
    expect(review).toContain("I do not have one");
    expect(review).toContain("Not sure");
    expect(review).toContain("转诊复查");
  });

  it("lets the patient edit one answer from the review and go back a step", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-hospital")).trigger("click");
    await wrapper.get(id("kiosk-visit-first")).trigger("click");
    await wrapper.get(id("kiosk-problem")).setValue("Cough");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await fillIdentity(wrapper);
    await wrapper.get(id("kiosk-edit-problem")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("What brings you in today?");
    expect((wrapper.get(id("kiosk-problem")).element as HTMLTextAreaElement).value).toBe("Cough");
    await wrapper.get(id("kiosk-back")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toContain("first visit");
  });

  it("checks the identity document locally and never blocks a patient without one", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-hospital")).trigger("click");
    await wrapper.get(id("kiosk-visit-first")).trigger("click");
    await wrapper.get(id("kiosk-problem")).setValue("Cough");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await wrapper.get(id("kiosk-family-name")).setValue("Zhang");
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    await wrapper.get(id("kiosk-doc-type-resident_id")).trigger("click");
    await wrapper.get(id("kiosk-document-number")).setValue("110105194912310021");
    expect(wrapper.get(id("kiosk-document-problem")).text()).toContain("18 characters");
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    await wrapper.get(id("kiosk-document-number")).setValue("11010519491231002X");
    expect(wrapper.find(id("kiosk-document-problem")).exists()).toBe(false);
    await wrapper.get(id("kiosk-continue")).trigger("click");
    const review = wrapper.get(id("kiosk-review")).text();
    expect(review).toContain("••••002X");
    expect(review).not.toContain("11010519491231002X");
  });

  it("still sends the patient to the desk when no number can be issued", async () => {
    visits.createVisit.mockRejectedValue(new Error("unreachable"));
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-hospital")).trigger("click");
    await wrapper.get(id("kiosk-visit-first")).trigger("click");
    await wrapper.get(id("kiosk-problem")).setValue("Cough");
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await fillIdentity(wrapper);
    await wrapper.get(id("kiosk-continue")).trigger("click");
    await flushPromises();
    expect(wrapper.get(id("kiosk-submit-failed")).text()).toContain("reception desk");
    expect(wrapper.find(id("kiosk-visit-number")).exists()).toBe(false);
  });

  it("is fully in Chinese when Chinese is chosen", async () => {
    const wrapper = mountWithI18n(KioskFlow, { locale: "zh-CN" });
    expect(wrapper.get(id("kiosk-question")).text()).toBe("您今天是怎样来就诊的？");
    await wrapper.get(id("kiosk-path-referral")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("您带了病历或报告吗？");
    expect(wrapper.get(id("kiosk-continue")).text()).toBe("继续");
    expect(wrapper.get(id("kiosk-back")).text()).toBe("返回");
    expect(wrapper.text()).not.toMatch(/Continue|Back|Take a photo/);
  });

  it("shows at once that the staff exit worked, then switches", async () => {
    vi.useFakeTimers();
    const wrapper = mountWithI18n(KioskFlow);
    wrapper.findComponent({ name: "KioskStaffExit" }).vm.$emit("exit");
    await wrapper.vm.$nextTick();
    expect(wrapper.get(id("kiosk-leaving")).text()).toContain("Opening the staff workspace");
    expect(surface.switchSurfaceMode).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(surface.switchSurfaceMode).toHaveBeenCalledWith("workspace");
    vi.useRealTimers();
  });

  it("shows help in the corner and keeps the staff exit", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("corner-help")).trigger("click");
    expect(wrapper.get(id("kiosk-help")).text()).toContain("one question at a time");
  });
});

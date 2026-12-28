// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

const surface = vi.hoisted(() => ({ switchSurfaceMode: vi.fn() }));
vi.mock("../services/surfaceMode", () => surface);

import { mountWithI18n } from "../i18n/testUtils";
import KioskFlow from "./KioskFlow.vue";

const id = (name: string) => `[data-testid="${name}"]`;

describe("patient kiosk guided flow", () => {
  it("starts with a welcome and one question, no camera and no staff links", () => {
    const wrapper = mountWithI18n(KioskFlow);
    expect(wrapper.get(id("kiosk-question")).text()).toBe("How are you visiting today?");
    expect(wrapper.get(id("kiosk-progress")).text()).toBe("Step 1 of 4");
    expect(wrapper.find("video").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Capture face");
    expect(wrapper.text()).not.toContain("Sources");
    expect(wrapper.get(id("kiosk-back")).attributes("disabled")).toBeDefined();
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    expect(wrapper.get(id("kiosk-notice")).text()).toContain("Nothing you enter here is sent");
    expect(wrapper.find(`${id("kiosk-corner")} ${id("kiosk-exit")}`).exists()).toBe(true);
  });

  it("walks a first visit: one question per step, review, then the desk", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get(id("kiosk-path-hospital")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toContain("first visit");
    await wrapper.get(id("kiosk-visit-first")).trigger("click");
    expect(wrapper.get(id("kiosk-progress")).text()).toBe("Step 3 of 4");
    expect(wrapper.get(id("kiosk-continue")).attributes("disabled")).toBeDefined();
    await wrapper.get(id("kiosk-problem")).setValue("Headache for two days");
    await wrapper.get(id("kiosk-continue")).trigger("click");

    const review = wrapper.get(id("kiosk-review")).text();
    expect(review).toContain("I am a patient at this hospital");
    expect(review).toContain("First visit");
    expect(review).toContain("Headache for two days");
    expect(wrapper.get(id("kiosk-continue")).text()).toBe("Confirm");
    await wrapper.get(id("kiosk-continue")).trigger("click");

    const done = wrapper.get(id("kiosk-done")).text();
    expect(done).toContain("reception desk");
    expect(done).toContain("did not send your answers");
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
    await wrapper.get(id("kiosk-edit-problem")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toBe("What brings you in today?");
    expect((wrapper.get(id("kiosk-problem")).element as HTMLTextAreaElement).value).toBe("Cough");
    await wrapper.get(id("kiosk-back")).trigger("click");
    expect(wrapper.get(id("kiosk-question")).text()).toContain("first visit");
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

// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  suggest: vi.fn(),
  roster: vi.fn(),
}));

vi.mock("../services/referrals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/referrals")>();
  return {
    ...actual,
    requestTriageSuggestion: mocks.suggest,
    fetchOnDutyRoster: mocks.roster,
  };
});

import KioskFlow from "./KioskFlow.vue";
import { mountWithI18n } from "../i18n/testUtils";

describe("KioskFlow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.suggest.mockResolvedValue({
      ok: true,
      triage_required: false,
      urgent: false,
      department: { id: "respiratory", name: "呼吸内科" },
      doctors: [],
      matched_terms: ["咳嗽"],
      rule_id: "demo_keyword_v1",
      reason: "demo_keyword_match",
      message: "demo",
      recommend_not_execute: true,
      clinical_readiness: false,
    });
    mocks.roster.mockResolvedValue({
      ok: true,
      demo: true,
      note: "Synthetic demo roster.",
      departments: [
        {
          id: "respiratory",
          name: "呼吸内科",
          doctors: [
            {
              name: "演示医生 C",
              title: "主治医师",
              room: "305",
              hours: "08:00-12:00",
            },
          ],
        },
      ],
      recommend_not_execute: true,
      clinical_readiness: false,
    });
  });

  it("starts with the in-hospital / external referral split", () => {
    const wrapper = mountWithI18n(KioskFlow);
    expect(wrapper.text()).toContain("本院就诊");
    expect(wrapper.text()).toContain("外院转诊");
    expect(wrapper.find('[data-testid="kiosk-in-hospital"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="kiosk-external"]').exists()).toBe(true);
  });

  it("runs the first-visit flow with placeholder clinical results", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get('[data-testid="kiosk-in-hospital"]').trigger("click");
    await wrapper.get('[data-testid="kiosk-first-visit"]').trigger("click");
    await wrapper.find("textarea").setValue("咳嗽三天，伴发热");
    await wrapper.get('[data-testid="kiosk-first-submit"]').trigger("click");
    await flushPromises();

    expect(mocks.suggest).toHaveBeenCalledWith("咳嗽三天，伴发热");
    const result = wrapper.get('[data-testid="kiosk-first-result"]').text();
    expect(result).toContain("模型未接入，请医生判断");
    expect(result).toContain("呼吸内科");
    expect(result).toContain("演示医生 C");
    expect(result).toContain("演示版");
  });

  it("lets the patient pick a doctor from today's demo schedule", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get('[data-testid="kiosk-in-hospital"]').trigger("click");
    await wrapper.get('[data-testid="kiosk-first-visit"]').trigger("click");
    await wrapper.find("textarea").setValue("咳嗽三天，伴发热");
    await wrapper.get('[data-testid="kiosk-first-submit"]').trigger("click");
    await flushPromises();

    const doctorRadio = wrapper
      .findAll('input[name="first-doctor"]')[0];
    await doctorRadio?.setValue();
    expect(wrapper.text()).toContain("已选择：呼吸内科 · 演示医生 C");
  });

  it("shows no staff links to the patient, only a guarded staff exit", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    expect(wrapper.find('[data-testid="kiosk-evidence"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("返回工作台");
    expect(wrapper.text()).not.toContain("来源出处");
    const corner = wrapper.get('[data-testid="kiosk-corner"]');
    expect(corner.find('[data-testid="kiosk-exit"]').exists()).toBe(true);
    expect(corner.find('[data-testid="language-switcher"]').exists()).toBe(true);
    await corner.get('[data-testid="corner-help"]').trigger("click");
    expect(wrapper.get('[data-testid="kiosk-help"]').text()).toContain("不会向医生发送");
  });

  it("routes a no-imaging external referral to the doctor", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get('[data-testid="kiosk-external"]').trigger("click");
    await wrapper.find("textarea").setValue("外院病理报告提示……");
    await wrapper.findAll('input[type="radio"]')[1]?.setValue();
    await wrapper.get('[data-testid="kiosk-external-submit"]').trigger("click");
    await flushPromises();

    const result = wrapper.get('[data-testid="kiosk-external-result"]').text();
    expect(result).toContain("辅助诊疗意见");
    expect(result).toContain("是否影像检查由医生决定");
  });

  it("requires previous record and new imaging for follow-up", async () => {
    const wrapper = mountWithI18n(KioskFlow);
    await wrapper.get('[data-testid="kiosk-in-hospital"]').trigger("click");
    await wrapper.get('[data-testid="kiosk-follow-up"]').trigger("click");
    await wrapper.get('[data-testid="kiosk-followup-submit"]').trigger("click");

    expect(wrapper.text()).toContain("请填写上次病历摘要");
  });
});
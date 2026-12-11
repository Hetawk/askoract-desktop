// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  suggest: vi.fn(),
  roster: vi.fn(),
}));

vi.mock("../services/caseIntake", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/caseIntake")>();
  return {
    ...actual,
    submitCaseIntake: mocks.submit,
  };
});

vi.mock("../services/referrals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/referrals")>();
  return {
    ...actual,
    requestTriageSuggestion: mocks.suggest,
    fetchOnDutyRoster: mocks.roster,
  };
});

import CaseIntakePanel from "./CaseIntakePanel.vue";
import { mountWithI18n } from "../i18n/testUtils";

const ACCEPTED = {
  ok: true,
  accepted: true,
  stored: false,
  task: "case_intake",
  has_imaging: false,
  has_report_pdf: false,
  needs_clinician_review: true,
  analysis_available: false,
  reason: "analysis_model_not_configured",
  message: "Accepted.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

describe("CaseIntakePanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.submit.mockResolvedValue(ACCEPTED);
    mocks.suggest.mockResolvedValue({
      ok: true,
      triage_required: true,
      urgent: false,
      department: null,
      doctors: [],
      matched_terms: [],
      rule_id: "demo_keyword_v1",
      reason: "no_rule_match",
      message: "Please use the triage desk.",
      recommend_not_execute: true,
      clinical_readiness: false,
    });
    mocks.roster.mockResolvedValue({
      ok: true,
      demo: true,
      note: "Synthetic demo roster.",
      departments: [
        {
          id: "general",
          name: "全科医学科",
          doctors: [
            {
              name: "演示医生 A",
              title: "主治医师",
              room: "201",
              hours: "08:00-12:00",
            },
          ],
        },
      ],
      recommend_not_execute: true,
      clinical_readiness: false,
    });
  });

  it("stays collapsed by default so no upload field is present", () => {
    const wrapper = mountWithI18n(CaseIntakePanel);

    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="case-intake-toggle"]').exists()).toBe(true);
  });

  it("offers a pathology PDF input when opened", async () => {
    const wrapper = mountWithI18n(CaseIntakePanel);
    await wrapper.get('[data-testid="case-intake-toggle"]').trigger("click");

    expect(wrapper.find('[data-testid="case-pdf-input"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Pathology report PDF");
  });

  it("submits a text-only case and emits the accepted case", async () => {
    const wrapper = mountWithI18n(CaseIntakePanel);
    await wrapper.get('[data-testid="case-intake-toggle"]').trigger("click");
    await wrapper.get("#case-report").setValue("Synthetic demo report.");

    const noOption = wrapper.findAll('input[type="radio"]')[1];
    await noOption?.setValue();

    expect(wrapper.text()).toContain("clinician");
    await wrapper.get('[data-testid="case-submit"]').trigger("click");
    await flushPromises();

    expect(mocks.submit).toHaveBeenCalledWith({
      reportText: "Synthetic demo report.",
      hasImaging: false,
      reportPdf: undefined,
    });
    expect(wrapper.get('[data-testid="case-status"]').text()).toContain(
      "Case accepted",
    );
    expect(wrapper.emitted("case-ready")?.[0]?.[0]).toMatchObject({
      hasImaging: false,
      image: null,
    });
  });

  it("shows the triage note and today's demo schedule when there is no imaging", async () => {
    const wrapper = mountWithI18n(CaseIntakePanel);
    await wrapper.get('[data-testid="case-intake-toggle"]').trigger("click");
    await wrapper.get("#case-report").setValue("Synthetic demo report.");
    await wrapper.findAll('input[type="radio"]')[1]?.setValue();
    await wrapper.get('[data-testid="case-submit"]').trigger("click");
    await flushPromises();

    const referralButton = wrapper.get('[data-testid="referral-button"]');
    await referralButton.trigger("click");
    await flushPromises();

    expect(mocks.suggest).toHaveBeenCalledWith("Synthetic demo report.");
    expect(wrapper.text()).toContain("triage desk");
    expect(wrapper.text()).toContain("全科医学科");
    expect(wrapper.text()).toContain("演示医生 A");
  });

  it("shows a keyword-routed department and its demo doctors", async () => {
    mocks.suggest.mockResolvedValue({
      ok: true,
      triage_required: false,
      urgent: false,
      department: { id: "respiratory", name: "呼吸内科" },
      doctors: [],
      matched_terms: ["咳嗽"],
      rule_id: "demo_keyword_v1",
      reason: "demo_keyword_match",
      message: "Demo routing only.",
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

    const wrapper = mountWithI18n(CaseIntakePanel);
    await wrapper.get('[data-testid="case-intake-toggle"]').trigger("click");
    await wrapper.get("#case-report").setValue("咳嗽三天");
    await wrapper.findAll('input[type="radio"]')[1]?.setValue();
    await wrapper.get('[data-testid="case-submit"]').trigger("click");
    await flushPromises();
    await wrapper.get('[data-testid="referral-button"]').trigger("click");
    await flushPromises();

    expect(mocks.suggest).toHaveBeenCalledWith("咳嗽三天");
    expect(wrapper.text()).toContain("Suggested department: 呼吸内科");
    expect(wrapper.text()).toContain("Matched: 咳嗽");
    expect(wrapper.text()).toContain("演示医生 C");
  });

it("requires an image when the patient answers yes", async () => {
    const wrapper = mountWithI18n(CaseIntakePanel);
    await wrapper.get('[data-testid="case-intake-toggle"]').trigger("click");
    await wrapper.get("#case-report").setValue("Synthetic demo report.");

    const yesOption = wrapper.findAll('input[type="radio"]')[0];
    await yesOption?.setValue();

    expect(wrapper.find('input[type="file"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="case-dropzone"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("WeChat mini-program");
    expect(
      wrapper.get('[data-testid="case-submit"]').attributes("disabled"),
    ).toBeDefined();
  });
});
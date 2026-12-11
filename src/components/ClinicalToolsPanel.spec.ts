// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  segment: vi.fn(),
  forecast: vi.fn(),
}));

vi.mock("../services/clinicalTools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/clinicalTools")>();
  return {
    ...actual,
    requestLesionSegmentation: mocks.segment,
    requestDrugResponsePrediction: mocks.forecast,
  };
});

import ClinicalToolsPanel from "./ClinicalToolsPanel.vue";
import { mountWithI18n } from "../i18n/testUtils";

const UNAVAILABLE = {
  ok: false,
  available: false,
  task: "lesion_segmentation",
  model: null,
  model_configured: false,
  reason: "model_not_configured",
  message: "Model not configured.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

describe("ClinicalToolsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.segment.mockResolvedValue(UNAVAILABLE);
    mocks.forecast.mockResolvedValue({
      ...UNAVAILABLE,
      task: "drug_response_prediction",
    });
  });

  it("shows the fail-closed state after a segmentation request", async () => {
    const wrapper = mountWithI18n(ClinicalToolsPanel);

    await wrapper.get('[data-testid="segment-lesion"]').trigger("click");
    await flushPromises();

    expect(mocks.segment).toHaveBeenCalledWith({ source: "demo" });
    const status = wrapper.get('[data-testid="segment-status"]').text();
    expect(status).toContain("Interface ready");
    expect(status).toContain("model_not_configured");
  });

  it("keeps predict disabled until a drug is entered, then posts the form", async () => {
    const wrapper = mountWithI18n(ClinicalToolsPanel);
    const button = wrapper.get('[data-testid="predict-response"]');
    expect(button.attributes("disabled")).toBeDefined();

    await wrapper.get("#tool-drugs").setValue("demo A, demo B");
    expect(button.attributes("disabled")).toBeUndefined();

    await button.trigger("click");
    await flushPromises();

    expect(mocks.forecast).toHaveBeenCalledWith({
      drugs: ["demo A", "demo B"],
      horizonDays: 30,
    });
    expect(wrapper.get('[data-testid="forecast-status"]').text()).toContain(
      "Interface ready",
    );
  });

  it("renders the Chinese status text", async () => {
    const wrapper = mountWithI18n(ClinicalToolsPanel, { locale: "zh-CN" });

    await wrapper.get('[data-testid="segment-lesion"]').trigger("click");
    await flushPromises();

    expect(wrapper.get('[data-testid="segment-status"]').text()).toContain(
      "接口已就绪",
    );
  });
});
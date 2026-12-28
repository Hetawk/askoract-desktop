// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchSources: vi.fn(),
}));

vi.mock("../services/evidence", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/evidence")>();
  return {
    ...actual,
    fetchEvidenceSources: mocks.fetchSources,
  };
});

import EvidenceSourcesPanel from "./EvidenceSourcesPanel.vue";
import { mountWithI18n } from "../i18n/testUtils";

describe("EvidenceSourcesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchSources.mockResolvedValue({
      ok: true,
      available: false,
      task: "evidence_sources",
      reason: "evidence_dataset_not_configured",
      message: "Not connected.",
      groups: [
        { id: "clinical_guidelines", label: "Clinical guidance", sources: [] },
        { id: "medication", label: "Medication sources", sources: [] },
        { id: "datasets", label: "Datasets", sources: [] },
      ],
      recommend_not_execute: true,
      clinical_readiness: false,
    });
  });

  it("shows the not-connected badge and the three empty groups", async () => {
    const wrapper = mountWithI18n(EvidenceSourcesPanel);
    await flushPromises();

    expect(wrapper.get('[data-testid="evidence-availability"]').text()).toContain(
      "Source datasets not connected",
    );
    expect(wrapper.text()).toContain("Clinical guidance");
    expect(wrapper.text()).toContain("Medication sources");
    expect(wrapper.text()).toContain("Datasets & knowledge bases");
    expect(wrapper.text()).toContain("No sources yet");
  });

  it("shows an error when the source service is unavailable", async () => {
    mocks.fetchSources.mockRejectedValue(new Error("offline"));
    const wrapper = mountWithI18n(EvidenceSourcesPanel);
    await flushPromises();

    expect(wrapper.text()).toContain("Evidence sources are not connected yet.");
  });
});
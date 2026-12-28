// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import CapturedPicturePanel from "./CapturedPicturePanel.vue";

const base = {
  dataUrl: "data:image/jpeg;base64,/9j/4AAQ",
  stage: "preview" as const,
  visionStatus: null,
  asking: false,
  answer: "",
  answerModel: "",
  error: "" as const,
};

describe("captured picture panel", () => {
  it("previews the picture with Use and Retake", async () => {
    const wrapper = mountWithI18n(CapturedPicturePanel, { props: base });
    expect(wrapper.get('[data-testid="captured-picture-image"]').attributes("src")).toBe(
      base.dataUrl,
    );
    await wrapper.get('[data-testid="picture-use"]').trigger("click");
    await wrapper.get('[data-testid="picture-retake"]').trigger("click");
    expect(wrapper.emitted("use")).toHaveLength(1);
    expect(wrapper.emitted("retake")).toHaveLength(1);
    expect(wrapper.find('[data-testid="picture-ask"]').exists()).toBe(false);
  });

  it("shows an honest empty state when no vision model is running", () => {
    const wrapper = mountWithI18n(CapturedPicturePanel, {
      props: {
        ...base,
        stage: "attached",
        visionStatus: { configured: false, reachable: false, model: "" },
      },
    });
    expect(wrapper.get('[data-testid="picture-no-model"]').text()).toContain(
      "No vision model is running",
    );
    expect(wrapper.get('[data-testid="picture-ask"]').attributes("disabled")).toBeDefined();
    expect(wrapper.find('[data-testid="picture-answer"]').exists()).toBe(false);
  });

  it("sends the question when a model is running and labels the answer", async () => {
    const wrapper = mountWithI18n(CapturedPicturePanel, {
      props: {
        ...base,
        stage: "attached",
        visionStatus: { configured: true, reachable: true, model: "qwen3-vl-30b" },
        answer: "A desk with a blue cup.",
        answerModel: "qwen3-vl-30b",
      },
    });
    await wrapper.get('[data-testid="picture-question"]').setValue("What is on the desk?");
    await wrapper.get('[data-testid="picture-ask"]').trigger("click");
    expect(wrapper.emitted("ask")?.[0]).toEqual(["What is on the desk?"]);
    const answer = wrapper.get('[data-testid="picture-answer"]').text();
    expect(answer).toContain("A desk with a blue cup.");
    expect(answer).toContain("Not a diagnosis");
    expect(wrapper.find('[data-testid="picture-no-model"]').exists()).toBe(false);
  });

  it("can remove the picture", async () => {
    const wrapper = mountWithI18n(CapturedPicturePanel, {
      props: { ...base, stage: "attached" },
    });
    await wrapper.get('[data-testid="picture-remove"]').trigger("click");
    expect(wrapper.emitted("remove")).toHaveLength(1);
  });
});

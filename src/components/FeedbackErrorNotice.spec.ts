// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import FeedbackErrorNotice from "./FeedbackErrorNotice.vue";

describe("feedback error notice", () => {
  it("shows the error as an alert with retry and dismiss", async () => {
    const wrapper = mountWithI18n(FeedbackErrorNotice, {
      props: { message: "The Spark model is not reachable.", canRetry: true },
    });
    const notice = wrapper.get('[data-testid="feedback-error-notice"]');
    expect(notice.attributes("role")).toBe("alert");
    expect(notice.text()).toContain("No reply was generated");
    expect(notice.text()).toContain("The Spark model is not reachable.");
    await wrapper.get('[data-testid="feedback-error-retry"]').trigger("click");
    await wrapper.get('[data-testid="feedback-error-dismiss"]').trigger("click");
    expect(wrapper.emitted("retry")).toHaveLength(1);
    expect(wrapper.emitted("dismiss")).toHaveLength(1);
  });

  it("disables retry while another reply is in flight", () => {
    const wrapper = mountWithI18n(FeedbackErrorNotice, {
      props: { message: "Timed out.", canRetry: false },
    });
    expect(
      wrapper.get('[data-testid="feedback-error-retry"]').attributes("disabled"),
    ).toBeDefined();
  });
});

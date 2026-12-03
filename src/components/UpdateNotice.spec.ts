// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import UpdateNotice from "./UpdateNotice.vue";

describe("desktop update notice", () => {
  it("offers download now and later when an update is available", async () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "available",
        version: "0.1.5",
        progress: null,
        errorMessage: "",
      },
    });

    expect(wrapper.text()).toContain("Update available");
    expect(wrapper.text()).toContain("AskOrAct Desktop 0.1.5");
    await wrapper.get('[data-testid="update-download"]').trigger("click");
    expect(wrapper.emitted("install")).toHaveLength(1);
    await wrapper.get('[data-testid="update-later"]').trigger("click");
    expect(wrapper.emitted("dismiss")).toHaveLength(1);
  });

  it("surfaces update errors with an explicit retry action", async () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "error",
        version: "",
        progress: null,
        errorMessage: "Check your internet connection.",
      },
    });

    expect(wrapper.get('[role="alert"]').text()).toContain("Check your internet connection.");
    await wrapper.get('[data-testid="update-retry"]').trigger("click");
    expect(wrapper.emitted("check")).toHaveLength(1);
  });

  it("reports download progress and prevents duplicate installs", () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "downloading",
        version: "0.1.5",
        progress: 37,
        errorMessage: "",
      },
    });

    expect(wrapper.get('[data-testid="update-progress-label"]').text()).toContain(
      "Downloading update · 37%",
    );
    expect(
      (wrapper.get('[data-testid="update-progress"]').element as HTMLProgressElement).value,
    ).toBe(37);
    expect(
      (wrapper.get('[data-testid="update-installing"]').element as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("prompts to restart the app now or later when the update is ready", async () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "ready",
        version: "0.1.5",
        progress: 100,
        errorMessage: "",
      },
    });

    expect(wrapper.text()).toContain("ready");
    expect(wrapper.text()).toMatch(/restart AskOrAct Desktop|app only/i);
    await wrapper.get('[data-testid="update-restart-now"]').trigger("click");
    expect(wrapper.emitted("restartNow")).toHaveLength(1);
    await wrapper.get('[data-testid="update-restart-later"]').trigger("click");
    expect(wrapper.emitted("restartLater")).toHaveLength(1);
  });
});

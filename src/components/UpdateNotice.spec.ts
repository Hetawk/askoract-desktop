// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import UpdateNotice from "./UpdateNotice.vue";

describe("desktop update notice", () => {
  it("offers a user-controlled update install and defer action", async () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "available",
        version: "0.1.1",
        progress: null,
        errorMessage: "",
      },
    });

    expect(wrapper.text()).toContain("AskOrAct Desktop 0.1.1 is available");
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("install")).toHaveLength(1);
    await wrapper.findAll("button")[1]!.trigger("click");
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
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("check")).toHaveLength(1);
  });

  it("reports download progress and prevents duplicate installs", () => {
    const wrapper = mountWithI18n(UpdateNotice, {
      props: {
        status: "downloading",
        version: "0.1.1",
        progress: 37,
        errorMessage: "",
      },
    });

    expect(wrapper.text()).toContain("Downloading update · 37%");
    expect(
      (wrapper.get('[aria-label="Update download progress"]').element as HTMLProgressElement).value,
    ).toBe(37);
    expect((wrapper.get("button").element as HTMLButtonElement).disabled).toBe(true);
  });
});

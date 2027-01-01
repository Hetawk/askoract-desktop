// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import type { ModelStatus } from "../services/modelStatus";
import SparkStatusNotice from "./SparkStatusNotice.vue";

function status(reach8b: boolean, reach32b: boolean): ModelStatus {
  return {
    defaultModel: "qwen3-8b",
    externalModelEnabled: false,
    sparkReachable: reach8b || reach32b,
    tested: "",
    models: [
      { id: "qwen3-8b", name: "Qwen3-8B", reachable: reach8b },
      { id: "qwen3-32b", name: "Qwen3-32B", reachable: reach32b },
    ],
    reachable: { "qwen3-8b": reach8b, "qwen3-32b": reach32b },
  };
}

describe("Spark status notice", () => {
  it("stays hidden while the selected model answers or status is unknown", () => {
    const ok = mountWithI18n(SparkStatusNotice, {
      props: { chatModel: "qwen3-8b", status: status(true, false), checking: false },
    });
    expect(ok.find('[data-testid="spark-status-notice"]').exists()).toBe(false);
    const unknown = mountWithI18n(SparkStatusNotice, {
      props: { chatModel: "qwen3-8b", status: null, checking: false },
    });
    expect(unknown.find('[data-testid="spark-status-notice"]').exists()).toBe(false);
  });

  it("shows a clear error and a re-check when the Spark is not reachable", async () => {
    const wrapper = mountWithI18n(SparkStatusNotice, {
      props: { chatModel: "qwen3-8b", status: status(false, false), checking: false },
    });
    const notice = wrapper.get('[data-testid="spark-status-notice"]');
    expect(notice.attributes("role")).toBe("alert");
    expect(notice.text()).toContain("Qwen3-8B on the Spark is not reachable");
    expect(notice.text()).toContain("does not start or stop Spark models");
    expect(wrapper.find('[data-testid="spark-use-alternative"]').exists()).toBe(false);
    await wrapper.get('[data-testid="spark-check-again"]').trigger("click");
    expect(wrapper.emitted("checkAgain")).toHaveLength(1);
  });

  it("offers the Spark model that is answering", async () => {
    const wrapper = mountWithI18n(SparkStatusNotice, {
      props: { chatModel: "qwen3-32b", status: status(true, false), checking: false },
    });
    await wrapper.get('[data-testid="spark-use-alternative"]').trigger("click");
    expect(wrapper.emitted("useModel")?.[0]).toEqual(["qwen3-8b"]);
  });

  it("disables the re-check while a check is running", () => {
    const wrapper = mountWithI18n(SparkStatusNotice, {
      props: { chatModel: "qwen3-8b", status: status(false, false), checking: true },
    });
    expect(
      wrapper.get('[data-testid="spark-check-again"]').attributes("disabled"),
    ).toBeDefined();
  });
});

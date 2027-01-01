// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import { parseModelStatus } from "../services/modelStatus";
import ModelPicker from "./ModelPicker.vue";

const status = parseModelStatus({
  default_model: "qwen3-8b",
  tested: "2026-12-30",
  external_model_enabled: false,
  models: [
    { id: "qwen3-8b", name: "Qwen3-8B", configured: true, reachable: false },
    { id: "phi-4", name: "Phi-4", configured: true, reachable: true },
  ],
});
const id = (name: string) => `[data-testid="${name}"]`;

describe("model picker", () => {
  it("lists the offered models and says which one is running", () => {
    const wrapper = mountWithI18n(ModelPicker, { props: { chatModel: "phi-4", modelStatus: status } });
    const options = wrapper.findAll("option").map((option) => option.text());
    expect(options).toEqual(["Qwen3-8B · default · not started", "Phi-4 · running"]);
    expect(wrapper.get(id("model-picker-running")).text()).toContain("Phi-4 is running");
    expect(wrapper.find(id("chat-model-external")).exists()).toBe(false);
    expect(wrapper.text()).toContain("2026-12-30");
  });

  it("says how to start a model that is not running, and does not start it", () => {
    const wrapper = mountWithI18n(ModelPicker, { props: { chatModel: "qwen3-8b", modelStatus: status } });
    const notice = wrapper.get(id("model-picker-not-started")).text();
    expect(notice).toContain("Qwen3-8B is not started");
    expect(notice).toContain("serve-chat-model.sh start qwen3-8b");
    expect(notice).toContain("never starts or stops");
  });

  it("emits the chosen model", async () => {
    const wrapper = mountWithI18n(ModelPicker, { props: { chatModel: "qwen3-8b", modelStatus: status } });
    await wrapper.get(id("chat-model")).setValue("phi-4");
    expect(wrapper.emitted("update:chatModel")?.[0]).toEqual(["phi-4"]);
  });

  it("offers the two service models while the list is unknown", () => {
    const wrapper = mountWithI18n(ModelPicker, { props: { chatModel: "qwen3-8b", modelStatus: null } });
    expect(wrapper.findAll("option").map((option) => option.text())).toEqual(["Qwen3-8B", "Qwen3-32B"]);
    expect(wrapper.find(id("model-picker-checking")).exists()).toBe(true);
  });
});

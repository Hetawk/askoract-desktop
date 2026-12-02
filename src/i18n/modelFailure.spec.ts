// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createAppI18n, messages, modelFailureMessage } from "./index";
import { MODEL_REASON_CODES, parseModelFailure } from "../services/modelErrors";

function translator(locale: "en" | "zh-CN") {
  const i18n = createAppI18n(locale);
  return (key: string, values?: Record<string, unknown>) =>
    (values ? i18n.global.t(key, values) : i18n.global.t(key)) as string;
}

describe("model failure messages", () => {
  it("includes the real reason and safe detail in English", () => {
    const text = modelFailureMessage(translator("en"), "download", {
      code: "model_download_http",
      detail: "403 huggingface.co",
    });
    expect(text).toContain("could not be downloaded");
    expect(text).toContain("returned an error");
    expect(text).toContain("403 huggingface.co");
  });

  it("includes the real reason in Chinese", () => {
    const text = modelFailureMessage(translator("zh-CN"), "install", {
      code: "model_disk_full",
    });
    expect(text).toContain("无法安装本地模型");
    expect(text).toContain("磁盘空间不足");
  });

  it("falls back to the generic text for unknown codes", () => {
    expect(modelFailureMessage(translator("en"), "install", { code: "mystery" })).toBe(
      messages.en.errors.modelInstallFailed,
    );
  });

  it("has EN and zh-CN text for every reason code", () => {
    for (const code of MODEL_REASON_CODES) {
      expect(messages.en.errors.modelReason).toHaveProperty(code);
      expect(messages["zh-CN"].errors.modelReason).toHaveProperty(code);
    }
  });

  it("parses code:detail rejections from the desktop shell", () => {
    expect(parseModelFailure("model_download_http:503 huggingface.co")).toEqual({
      code: "model_download_http",
      detail: "503 huggingface.co",
    });
    expect(parseModelFailure("Some wild text")).toMatchObject({ code: "model_download_failed" });
  });
});

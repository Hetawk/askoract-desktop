// @vitest-environment node

import { describe, expect, it } from "vitest";
import { agentStatusLabel, createAppI18n } from "../i18n";
import { FEEDBACK_RESEARCHING_AFTER_MS, resolveAgentUiStatus } from "./agentStatus";

describe("resolveAgentUiStatus", () => {
  const base = {
    feedbackLoading: false,
    assistantSpeaking: false,
  };

  it("shows ready while idle (not a separate wake-listening label)", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "idle" })).toBe("ready");
  });

  it("uses Listening only for active mic capture", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "listening" })).toBe("listening");
  });

  it("names speech processing separately from feedback work", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "transcribing" })).toBe(
      "processing_speech",
    );
    expect(
      resolveAgentUiStatus({
        ...base,
        voiceState: "idle",
        feedbackLoading: true,
        feedbackElapsedMs: 500,
      }),
    ).toBe("figuring_out");
    expect(
      resolveAgentUiStatus({
        ...base,
        voiceState: "idle",
        feedbackLoading: true,
        feedbackElapsedMs: FEEDBACK_RESEARCHING_AFTER_MS,
      }),
    ).toBe("researching");
  });

  it("prefers Responding while the assistant is speaking", () => {
    expect(
      resolveAgentUiStatus({
        ...base,
        voiceState: "idle",
        assistantSpeaking: true,
        feedbackLoading: true,
      }),
    ).toBe("responding");
  });

  it("marks a missing Whisper model as unavailable", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "model_missing" })).toBe(
      "unavailable",
    );
  });

  it("reports unavailable honestly when wake mic engine is unavailable", () => {
    expect(
      resolveAgentUiStatus({ ...base, voiceState: "idle", wakeUnavailable: true }),
    ).toBe("unavailable");
  });
});

describe("agentStatusLabel", () => {
  it("localizes the ready wake prompt in EN and ZH", () => {
    const en = createAppI18n("en");
    const zh = createAppI18n("zh-CN");
    expect(agentStatusLabel(en.global.t, "ready", "Hey Acuract")).toBe("Say Hey Acuract");
    expect(agentStatusLabel(zh.global.t, "ready", "Hey Acuract")).toBe("请说 Hey Acuract");
  });

  it("prompts Talk instead of the wake phrase in Direct talk mode", () => {
    const en = createAppI18n("en");
    const zh = createAppI18n("zh-CN");
    expect(agentStatusLabel(en.global.t, "ready", "Hey Acuract", "direct")).toBe("Press Talk");
    expect(agentStatusLabel(zh.global.t, "ready", "Hey Acuract", "direct")).toBe("请点击「说话」");
    expect(agentStatusLabel(en.global.t, "listening", "Hey Acuract", "direct")).toBe("Listening…");
  });

  it("uses polished busy phrases for processing, thinking, and long waits", () => {
    const en = createAppI18n("en");
    const zh = createAppI18n("zh-CN");
    expect(agentStatusLabel(en.global.t, "processing_speech", "Hey Acuract")).toBe(
      "Processing speech…",
    );
    expect(agentStatusLabel(en.global.t, "figuring_out", "Hey Acuract")).toBe("Thinking…");
    expect(agentStatusLabel(zh.global.t, "figuring_out", "Hey Acuract")).toBe("思考中…");
    expect(agentStatusLabel(en.global.t, "researching", "Hey Acuract")).toBe(
      "Preparing recommendations…",
    );
    expect(agentStatusLabel(zh.global.t, "researching", "Hey Acuract")).toBe("正在准备建议…");
    expect(agentStatusLabel(en.global.t, "responding", "Hey Acuract")).toBe("Speaking…");
    expect(agentStatusLabel(zh.global.t, "responding", "Hey Acuract")).toBe("正在朗读…");
  });
});

// @vitest-environment node

import { describe, expect, it } from "vitest";
import { agentStatusLabel, createAppI18n } from "../i18n";
import { resolveAgentUiStatus } from "./agentStatus";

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

  it("coalesces processing and feedback into Thinking", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "transcribing" })).toBe("thinking");
    expect(
      resolveAgentUiStatus({ ...base, voiceState: "idle", feedbackLoading: true }),
    ).toBe("thinking");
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
    expect(agentStatusLabel(en.global.t, "ready", "Hey AskOrAct")).toBe("Say Hey AskOrAct");
    expect(agentStatusLabel(zh.global.t, "ready", "Hey AskOrAct")).toBe("请说 Hey AskOrAct");
  });

  it("prompts Talk instead of the wake phrase in Direct talk mode", () => {
    const en = createAppI18n("en");
    const zh = createAppI18n("zh-CN");
    expect(agentStatusLabel(en.global.t, "ready", "Hey AskOrAct", "direct")).toBe("Press Talk");
    expect(agentStatusLabel(zh.global.t, "ready", "Hey AskOrAct", "direct")).toBe("请点击「说话」");
    expect(agentStatusLabel(en.global.t, "listening", "Hey AskOrAct", "direct")).toBe("Listening…");
  });
});

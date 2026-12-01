// @vitest-environment node

import { describe, expect, it } from "vitest";
import { resolveAgentUiStatus } from "./agentStatus";

describe("resolveAgentUiStatus", () => {
  const base = {
    feedbackLoading: false,
    assistantSpeaking: false,
    wakePhrase: "Hey AskOrAct",
  };

  it("shows the wake prompt while idle (not a separate wake-listening label)", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "idle" })).toEqual({
      status: "ready",
      label: "Say Hey AskOrAct",
    });
  });

  it("uses Listening only for active mic capture", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "listening" }).label).toBe(
      "Listening…",
    );
  });

  it("coalesces processing and feedback into Thinking", () => {
    expect(resolveAgentUiStatus({ ...base, voiceState: "transcribing" }).label).toBe(
      "Thinking…",
    );
    expect(
      resolveAgentUiStatus({ ...base, voiceState: "idle", feedbackLoading: true }).label,
    ).toBe("Thinking…");
  });

  it("prefers Responding while the assistant is speaking", () => {
    expect(
      resolveAgentUiStatus({
        ...base,
        voiceState: "idle",
        assistantSpeaking: true,
        feedbackLoading: true,
      }).label,
    ).toBe("Responding…");
  });

  it("respects a custom wake phrase for the ready label", () => {
    expect(
      resolveAgentUiStatus({
        ...base,
        voiceState: "idle",
        wakePhrase: "Hey Clinic",
      }).label,
    ).toBe("Say Hey Clinic");
  });
});

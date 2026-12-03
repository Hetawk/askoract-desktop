// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => false,
  invoke: vi.fn(),
}));

import {
  CONVERSATION_TURNS_STORAGE_KEY,
  clearConversationTurns,
  loadConversationTurns,
  saveConversationTurn,
} from "./conversationStore";

describe("conversationStore (web/localStorage path)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("round-trips transcript text and responses without audio", async () => {
    await saveConversationTurn({
      id: "turn-1",
      userText: "What should we ask next?",
      feedback: "Clarify the referral question first.",
      model: "qwen",
      mode: "wake",
      createdAt: 1_700_000_000_000,
    });

    const loaded = await loadConversationTurns();
    expect(loaded).toEqual([
      {
        id: "turn-1",
        userText: "What should we ask next?",
        feedback: "Clarify the referral question first.",
        model: "qwen",
        mode: "wake",
        createdAt: 1_700_000_000_000,
      },
    ]);
    expect(localStorage.getItem(CONVERSATION_TURNS_STORAGE_KEY)).toContain(
      "What should we ask next?",
    );
  });

  it("clears local history", async () => {
    await saveConversationTurn({
      id: "turn-1",
      userText: "Hello",
      feedback: "Hi",
      model: "qwen",
      mode: "direct",
      createdAt: 1,
    });
    await clearConversationTurns();
    expect(await loadConversationTurns()).toEqual([]);
  });
});

import { invoke, isTauri } from "@tauri-apps/api/core";
import type { ConversationTurn } from "./conversationTurns";

export const CONVERSATION_TURNS_STORAGE_KEY =
  "askoract.desktop.conversationTurns";

type StoredTurnRow = {
  id: string;
  user_text?: string;
  userText?: string;
  feedback: string;
  model: string;
  mode: string;
  created_at?: number;
  createdAt?: number;
};

function normalizeTurn(row: StoredTurnRow): ConversationTurn | null {
  const id = String(row.id ?? "").trim();
  const userText = String(row.user_text ?? row.userText ?? "").trim();
  const feedback = String(row.feedback ?? "").trim();
  if (!id || !userText || !feedback) {
    return null;
  }
  const createdAt = Number(row.created_at ?? row.createdAt ?? Date.now());
  return {
    id,
    userText,
    feedback,
    model: String(row.model ?? "").trim(),
    mode: String(row.mode ?? "wake").trim() || "wake",
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
  };
}

function readLocalTurns(): ConversationTurn[] {
  if (typeof localStorage === "undefined") {
    return [];
  }
  try {
    const raw = localStorage.getItem(CONVERSATION_TURNS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map((item) => normalizeTurn(item as StoredTurnRow))
      .filter((item): item is ConversationTurn => item !== null);
  } catch {
    return [];
  }
}

function writeLocalTurns(turns: ConversationTurn[]): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(CONVERSATION_TURNS_STORAGE_KEY, JSON.stringify(turns));
  } catch {
    // Quota / private mode — fail closed without breaking the turn.
  }
}

/** Load durable turn history (SQLite in Tauri; localStorage for --web). */
export async function loadConversationTurns(): Promise<ConversationTurn[]> {
  if (isTauri()) {
    try {
      const rows = await invoke<StoredTurnRow[]>("list_conversation_turns");
      return (rows ?? [])
        .map((row) => normalizeTurn(row))
        .filter((item): item is ConversationTurn => item !== null);
    } catch {
      return [];
    }
  }
  return readLocalTurns();
}

/** Persist one completed turn locally (text only — no audio/video). */
export async function saveConversationTurn(
  turn: ConversationTurn,
): Promise<void> {
  if (isTauri()) {
    await invoke("save_conversation_turn", {
      turn: {
        id: turn.id,
        user_text: turn.userText,
        feedback: turn.feedback,
        model: turn.model,
        mode: turn.mode,
        created_at: turn.createdAt,
      },
    });
    return;
  }
  const existing = readLocalTurns().filter((item) => item.id !== turn.id);
  writeLocalTurns([...existing, turn]);
}

/** Clear durable history (local only; never uploads). */
export async function clearConversationTurns(): Promise<void> {
  if (isTauri()) {
    await invoke("clear_conversation_turns");
    return;
  }
  writeLocalTurns([]);
}

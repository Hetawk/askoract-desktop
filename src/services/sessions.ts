import type { ConversationTurn } from "./conversationTurns";

/** A pause longer than this starts a new session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;

export interface ConversationSession {
  /** Stable id: the id of the first turn. */
  id: string;
  startedAt: number;
  endedAt: number;
  title: string;
  turns: ConversationTurn[];
}

function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  return chars.length > 60 ? `${chars.slice(0, 60).join("")}…` : clean;
}

/** Group saved turns into sessions, newest session first. Pure. */
export function groupTurnsIntoSessions(
  turns: ConversationTurn[],
  gapMs: number = SESSION_GAP_MS,
): ConversationSession[] {
  const ordered = [...turns].sort((a, b) => a.createdAt - b.createdAt);
  const sessions: ConversationSession[] = [];
  for (const turn of ordered) {
    const current = sessions[sessions.length - 1];
    if (current && turn.createdAt - current.endedAt <= gapMs) {
      current.turns.push(turn);
      current.endedAt = turn.createdAt;
    } else {
      sessions.push({
        id: turn.id,
        startedAt: turn.createdAt,
        endedAt: turn.createdAt,
        title: titleFrom(turn.userText),
        turns: [turn],
      });
    }
  }
  return sessions.reverse();
}

/** Case-insensitive search over what was said and what was recommended. */
export function searchSessions(
  sessions: ConversationSession[],
  query: string,
): ConversationSession[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) {
    return sessions;
  }
  return sessions.filter((session) =>
    session.turns.some(
      (turn) =>
        turn.userText.toLocaleLowerCase().includes(needle) ||
        turn.feedback.toLocaleLowerCase().includes(needle),
    ),
  );
}

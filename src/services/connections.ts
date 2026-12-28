/** What is connected right now, from the local API (booleans only). */
export interface ConnectionStatus {
  model: boolean;
  database: { configured: boolean; reachable: boolean };
  vision: { configured: boolean; reachable: boolean };
}

const URL = "http://127.0.0.1:8765/v1/connections";

function flag(value: unknown, key: string): boolean {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>)[key] === true;
}

/** Null when the API is offline or too old to say. */
export async function fetchConnectionStatus(): Promise<ConnectionStatus | null> {
  try {
    const response = await fetch(URL, { signal: AbortSignal.timeout(6_000) });
    if (!response.ok) return null;
    const payload = (await response.json()) as Record<string, unknown>;
    if (typeof payload !== "object" || payload === null || payload.api !== true) return null;
    return {
      model: flag(payload.model, "reachable"),
      database: {
        configured: flag(payload.database, "configured"),
        reachable: flag(payload.database, "reachable"),
      },
      vision: {
        configured: flag(payload.vision, "configured"),
        reachable: flag(payload.vision, "reachable"),
      },
    };
  } catch {
    return null;
  }
}

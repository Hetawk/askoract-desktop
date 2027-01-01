import type { ChatModel } from "./modelPreferences";

export interface OfferedModel {
  id: string;
  name: string;
  reachable: boolean;
}

export interface ModelStatus {
  defaultModel: string;
  tested: string;
  externalModelEnabled: boolean;
  sparkReachable: boolean;
  models: OfferedModel[];
  reachable: Record<string, boolean>;
}

const STATUS_URL = "http://127.0.0.1:8765/v1/feedback/models";
const FALLBACK_NAMES: Record<string, string> = {
  "qwen3-8b": "Qwen3-8B",
  "qwen3-32b": "Qwen3-32B",
};

export function modelName(id: string, status: ModelStatus | null): string {
  return status?.models.find((model) => model.id === id)?.name ?? FALLBACK_NAMES[id] ?? id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Parse the API answer; anything unexpected counts as "not reachable". */
export function parseModelStatus(payload: unknown): ModelStatus | null {
  if (!isRecord(payload) || !Array.isArray(payload.models)) {
    return null;
  }
  const models: OfferedModel[] = [];
  for (const item of payload.models) {
    if (!isRecord(item) || typeof item.id !== "string") continue;
    models.push({
      id: item.id,
      name: typeof item.name === "string" && item.name ? item.name : item.id,
      reachable: item.configured === true && item.reachable === true,
    });
  }
  const reachable = Object.fromEntries(models.map((model) => [model.id, model.reachable]));
  return {
    defaultModel: typeof payload.default_model === "string" ? payload.default_model : "qwen3-8b",
    tested: typeof payload.tested === "string" ? payload.tested : "",
    externalModelEnabled: payload.external_model_enabled === true,
    sparkReachable: models.some((model) => model.reachable),
    models,
    reachable,
  };
}

/** Ask the local API which Spark models answer. Null when the API cannot say. */
export async function fetchModelStatus(): Promise<ModelStatus | null> {
  try {
    const response = await fetch(STATUS_URL, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      return null;
    }
    return parseModelStatus(await response.json());
  } catch {
    return null;
  }
}

/** The paid endpoint is only a valid choice when the API host opted in. */
export function resolveChatModel(
  selected: ChatModel,
  status: ModelStatus | null,
): ChatModel {
  if (selected === "configured" && status && !status.externalModelEnabled) {
    return status.defaultModel;
  }
  // A remembered model that is no longer offered falls back to the default.
  if (
    selected !== "configured" &&
    status &&
    status.models.length > 0 &&
    !status.models.some((model) => model.id === selected)
  ) {
    return status.defaultModel;
  }
  return selected;
}

/** Another Spark model that answers now, to offer when the selected one does not. */
export function reachableAlternative(
  selected: ChatModel,
  status: ModelStatus | null,
): string | null {
  if (!status || selected === "configured" || status.reachable[selected]) {
    return null;
  }
  return status.models.find((model) => model.reachable)?.id ?? null;
}

export function selectedModelUnreachable(
  selected: ChatModel,
  status: ModelStatus | null,
): boolean {
  return Boolean(status) && selected !== "configured" && !status!.reachable[selected];
}

/** How long after start an unreachable model is treated as "still connecting". */
export const STARTUP_GRACE_MS = 25_000;
export const STARTUP_RETRY_MS = 3_000;

/**
 * At start the SSH tunnel needs a few seconds. Until the grace time is over,
 * an unreachable model means "check again soon", not "show an error".
 */
export function stillConnecting(
  selected: ChatModel,
  status: ModelStatus | null,
  msSinceStart: number,
): boolean {
  return msSinceStart < STARTUP_GRACE_MS && (status === null || selectedModelUnreachable(selected, status));
}

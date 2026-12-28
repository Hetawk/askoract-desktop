import type { ChatModel } from "./modelPreferences";

export type SparkChatModel = Exclude<ChatModel, "configured">;

export interface ModelStatus {
  defaultModel: SparkChatModel;
  externalModelEnabled: boolean;
  sparkReachable: boolean;
  reachable: Record<SparkChatModel, boolean>;
}

const STATUS_URL = "http://127.0.0.1:8765/v1/feedback/models";
const SPARK_MODELS: SparkChatModel[] = ["qwen3-8b", "qwen3-32b"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Parse the API answer; anything unexpected counts as "not reachable". */
export function parseModelStatus(payload: unknown): ModelStatus | null {
  if (!isRecord(payload) || !Array.isArray(payload.models)) {
    return null;
  }
  const reachable: Record<SparkChatModel, boolean> = {
    "qwen3-8b": false,
    "qwen3-32b": false,
  };
  for (const item of payload.models) {
    if (!isRecord(item)) continue;
    const id = SPARK_MODELS.find((model) => model === item.id);
    if (id) {
      reachable[id] = item.configured === true && item.reachable === true;
    }
  }
  return {
    defaultModel: payload.default_model === "qwen3-32b" ? "qwen3-32b" : "qwen3-8b",
    externalModelEnabled: payload.external_model_enabled === true,
    sparkReachable: SPARK_MODELS.some((model) => reachable[model]),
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
  return selected;
}

/** Another Spark model that answers now, to offer when the selected one does not. */
export function reachableAlternative(
  selected: ChatModel,
  status: ModelStatus | null,
): SparkChatModel | null {
  if (!status || selected === "configured" || status.reachable[selected]) {
    return null;
  }
  return SPARK_MODELS.find((model) => status.reachable[model]) ?? null;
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

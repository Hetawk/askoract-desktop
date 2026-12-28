import type { ChatModel } from "./modelPreferences";

export interface DemoFeedbackResult {
  feedback: string;
  model: string;
}

const API_BASE_URL = "http://127.0.0.1:8765";
const CONFIGURED_FEEDBACK_TIMEOUT_MS = 35_000;
const SPARK_FEEDBACK_TIMEOUT_MS = 100_000;

export async function checkDemoApi(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) {
      return false;
    }
    const payload: unknown = await response.json();
    return (
      typeof payload === "object" &&
      payload !== null &&
      "ok" in payload &&
      payload.ok === true &&
      "clinical_readiness" in payload &&
      payload.clinical_readiness === false &&
      "feedback_model_selection_supported" in payload &&
      payload.feedback_model_selection_supported === true &&
      "feedback_model_status_supported" in payload &&
      payload.feedback_model_status_supported === true
    );
  } catch {
    return false;
  }
}

export async function requestDemoFeedback(
  transcript: string,
  model: ChatModel,
): Promise<DemoFeedbackResult> {
  if (!(await checkDemoApi())) {
    throw new Error(
      "The local API is unavailable or outdated and cannot honor the selected model. Restart the AskOrAct API before sending this turn; no transcript was sent.",
    );
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/v1/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript,
        confirmed_non_sensitive: true,
        model,
      }),
      signal: AbortSignal.timeout(
        model === "configured"
          ? CONFIGURED_FEEDBACK_TIMEOUT_MS
          : SPARK_FEEDBACK_TIMEOUT_MS,
      ),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        "The feedback request timed out. Check the Spark connection and try again.",
      );
    }
    throw new Error("Could not connect to the local AskOrAct feedback service.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The feedback service returned an invalid response.");
  }

  if (!response.ok) {
    let message = `Feedback request failed (HTTP ${response.status}).`;
    if (
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
    ) {
      message = payload.detail;
    } else if (
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
    ) {
      message = payload.error;
    }
    throw new Error(message);
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("feedback" in payload) ||
    typeof payload.feedback !== "string" ||
    !("model" in payload) ||
    typeof payload.model !== "string"
  ) {
    throw new Error("The feedback service returned an invalid response.");
  }

  if (model !== "configured" && payload.model !== model) {
    throw new Error(
      `The selected model was ${model}, but the local API reported ${payload.model}. Restart the AskOrAct API before retrying.`,
    );
  }

  return { feedback: payload.feedback, model: payload.model };
}

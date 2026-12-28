/**
 * Read-only Spark status for the launcher.
 *
 * The launcher opens an SSH tunnel (through the local API) and nothing more:
 * it never starts or stops a model service on the Spark.
 */
import http from "node:http";

export const MODEL_STATUS_URL = "http://127.0.0.1:8765/v1/feedback/models";
const LABELS = { "qwen3-8b": "Qwen3-8B", "qwen3-32b": "Qwen3-32B" };

function getJson(url, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const request = http.get(url, { timeout: timeoutMs }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        try {
          resolve(response.statusCode === 200 ? JSON.parse(body) : null);
        } catch {
          resolve(null);
        }
      });
    });
    request.on("error", () => resolve(null));
    request.on("timeout", () => {
      request.destroy();
      resolve(null);
    });
  });
}

/** @returns {string[]} ids of Spark models that answer through the tunnel */
export function reachableModels(payload) {
  if (!payload || !Array.isArray(payload.models)) return [];
  return payload.models
    .filter((item) => item && item.configured === true && item.reachable === true)
    .map((item) => String(item.id));
}

/**
 * Poll until a Spark model answers or the time is up (the tunnel needs a moment).
 */
export async function waitForSpark({
  fetchStatus = () => getJson(MODEL_STATUS_URL),
  attempts = 5,
  delayMs = 1500,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let payload = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    payload = await fetchStatus();
    if (reachableModels(payload).length > 0) break;
    if (attempt < attempts - 1) await sleep(delayMs);
  }
  return payload;
}

/** @returns {string[]} plain lines for the terminal */
export function formatSparkReport(payload) {
  const lines = [
    "Spark models: this launcher only opens the SSH tunnel (ports 18800-18802). It does not start or stop model services on the Spark.",
  ];
  const up = reachableModels(payload);
  if (up.length > 0) {
    const names = up.map((id) => LABELS[id] ?? id).join(", ");
    lines.push(`Spark models: ${names} is answering. Replies come from our own model.`);
    if (!up.includes("qwen3-8b")) {
      lines.push("Spark models: the default (Qwen3-8B) is off; pick the running model in Advanced settings.");
    }
  } else {
    lines.push(
      "Spark models: NOT REACHABLE. The app will open and show this as an error until a model answers.",
      "  1. Check the network/VPN and that `ssh askoract` works without a password prompt.",
      "  2. Models are on demand. If none is running, start one from the askoract folder:",
      "       ops/spark-models/manage-qwen.sh start qwen3-8b",
      "     (one model at a time; ask before switching if someone else is using the Spark).",
      "  3. Press Check again in the app.",
    );
  }
  if (payload && payload.external_model_enabled === true) {
    lines.push("External paid endpoint: ENABLED by ASKORACT_ALLOW_EXTERNAL_MODEL (off by default).");
  }
  return lines;
}

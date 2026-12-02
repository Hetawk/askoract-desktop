import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { parseModelFailure, WhisperModelError } from "./modelErrors";

export type WhisperModelPhase =
  | "missing"
  | "downloaded"
  | "installed"
  | "downloading"
  | "installing"
  | "error";

export type WhisperModelStatus = {
  phase: WhisperModelPhase;
  progress: number | null;
  installed: boolean;
  downloaded: boolean;
  installedPath: string;
  stagingPath: string;
  error?: string;
  errorDetail?: string;
  runtimeNote?: string;
};

async function invokeModelInstall(): Promise<void> {
  try {
    await invoke("install_local_whisper_model");
  } catch (err) {
    const { code, detail } = parseModelFailure(err);
    throw new WhisperModelError(code, detail);
  }
}

const BROWSER_API = "/__askoract/whisper-model";

const MISSING_STATUS: WhisperModelStatus = {
  phase: "missing",
  progress: null,
  installed: false,
  downloaded: false,
  installedPath: "",
  stagingPath: "models/ggml-tiny.bin",
};

async function browserJson(
  path: string,
  init?: RequestInit,
): Promise<WhisperModelStatus> {
  const response = await fetch(`${BROWSER_API}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers ?? {}) },
  });
  let body: WhisperModelStatus;
  try {
    body = (await response.json()) as WhisperModelStatus;
  } catch {
    // Non-JSON error page (proxy / dev-server crash): still report the HTTP status.
    return {
      ...MISSING_STATUS,
      phase: "error",
      error: "model_api_http",
      errorDetail: String(response.status),
    };
  }
  if (!response.ok && response.status !== 202) {
    return {
      ...MISSING_STATUS,
      ...body,
      phase: "error",
      error: body.error || "model_api_http",
      errorDetail: body.error ? body.errorDetail : String(response.status),
    };
  }
  return body;
}

export async function getWhisperModelStatus(): Promise<WhisperModelStatus> {
  if (isTauri()) {
    try {
      const installed = await invoke<boolean>("has_local_whisper_model");
      if (installed) {
        return {
          phase: "installed",
          progress: 100,
          installed: true,
          downloaded: true,
          installedPath: "(app data)",
          stagingPath: "(app data)",
        };
      }
      return {
        ...MISSING_STATUS,
        phase: "missing",
        installedPath: "(app data)",
        stagingPath: "(app data)",
      };
    } catch {
      return { ...MISSING_STATUS, phase: "error", error: "model_status_failed" };
    }
  }

  try {
    return await browserJson("/status");
  } catch {
    // Production static preview without Vite middleware.
    return {
      ...MISSING_STATUS,
      phase: "error",
      error: "browser_model_api_unavailable",
      runtimeNote:
        "Model download/install needs the Vite desktop preview (./commands) or the Tauri app.",
    };
  }
}

export async function downloadWhisperModel(): Promise<WhisperModelStatus> {
  if (isTauri()) {
    // Tauri install downloads + verifies into the final app-data path.
    await invokeModelInstall();
    return getWhisperModelStatus();
  }
  return browserJson("/download", { method: "POST" });
}

export async function installWhisperModel(): Promise<WhisperModelStatus> {
  if (isTauri()) {
    await invokeModelInstall();
    return getWhisperModelStatus();
  }
  return browserJson("/install", { method: "POST" });
}

export async function cancelWhisperModelDownload(): Promise<WhisperModelStatus | null> {
  if (isTauri()) {
    return null;
  }
  try {
    return await browserJson("/cancel", { method: "POST" });
  } catch {
    return null;
  }
}

/** Subscribe to Tauri voice-update progress while a model install runs. */
export async function subscribeToModelProgress(
  onProgress: (progress: number) => void,
): Promise<UnlistenFn | undefined> {
  if (!isTauri()) {
    return undefined;
  }
  return listen<{ state?: string; progress?: number }>("voice-update", (event) => {
    if (
      event.payload.state === "installing_model" &&
      typeof event.payload.progress === "number"
    ) {
      onProgress(event.payload.progress);
    }
  });
}

export function isBrowserVoiceCaptureLimited(): boolean {
  return !isTauri();
}

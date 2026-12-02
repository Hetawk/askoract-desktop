/** Stable failure from the model download/install path (never contains paths or secrets). */
export class WhisperModelError extends Error {
  code: string;
  detail?: string;
  constructor(code: string, detail?: string) {
    super(detail ? `${code}:${detail}` : code);
    this.name = "WhisperModelError";
    this.code = code;
    this.detail = detail;
  }
}

/** Parse "code" or "code:detail" (Tauri command rejections, Error.message). */
export function parseModelFailure(raw: unknown): { code: string; detail?: string } {
  const text = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  const index = text.indexOf(":");
  const code = (index === -1 ? text : text.slice(0, index)).trim();
  const detail = index === -1 ? undefined : text.slice(index + 1).trim() || undefined;
  return { code: /^[a-z0-9_]+$/.test(code) ? code : "model_download_failed", detail };
}

/** Error codes that have localized reason text under `errors.modelReason.*`. */
export const MODEL_REASON_CODES = [
  "model_download_timeout",
  "model_download_network",
  "model_download_tls",
  "model_download_http",
  "model_integrity_check_failed",
  "model_disk_full",
  "model_file_unavailable",
  "model_download_busy",
  "model_not_downloaded",
  "model_install_failed",
  "model_api_http",
  "download_cancelled",
  "model_download_failed",
] as const;

export type ModelReasonCode = (typeof MODEL_REASON_CODES)[number];

export function isModelReasonCode(code: string | undefined): code is ModelReasonCode {
  return !!code && (MODEL_REASON_CODES as readonly string[]).includes(code);
}

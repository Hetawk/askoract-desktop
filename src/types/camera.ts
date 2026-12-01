/**
 * Explicit camera session states for the Conversation workspace.
 * Camera is never ambient; Start/Stop is always clinician-controlled.
 */
export type CameraSessionState =
  | "off"
  | "requesting"
  | "live"
  | "error"
  | "denied"
  | "unavailable";

export const CAMERA_STATE_LABELS: Record<CameraSessionState, string> = {
  off: "Camera off",
  requesting: "Requesting camera access…",
  live: "Live preview",
  error: "Camera error",
  denied: "Camera permission denied",
  unavailable: "No camera available",
};

/** Local-only, synthetic quality cue — not a clinical image assessment. */
export type CameraQualityLevel = "ok" | "low_contrast" | "blurry" | "too_dark" | "too_bright";

export interface CameraQualityCue {
  level: CameraQualityLevel;
  /** 0–1 local heuristic score; higher means sharper / more usable for demo. */
  score: number;
  /** Short clinician-facing label; always demo-scoped. */
  label: string;
  /** When true, Review may show a Simulated ask_to_recapture recommendation. */
  suggestRecapture: boolean;
  capturedAt: number;
  /** Frames stay in memory; never uploaded unless a future gated path says so. */
  retention: "local_memory_only";
}

export interface CameraStillFrame {
  dataUrl: string;
  width: number;
  height: number;
  capturedAt: number;
  quality: CameraQualityCue;
}

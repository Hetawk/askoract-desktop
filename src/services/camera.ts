import type { CameraErrorCode } from "../i18n";
import type {
  CameraQualityCue,
  CameraQualityLevel,
  CameraSessionState,
  CameraStillFrame,
} from "../types/camera";

export type CameraStartResult =
  | { ok: true; stream: MediaStream; activeDeviceLabel?: string }
  | {
      ok: false;
      state: Extract<CameraSessionState, "denied" | "unavailable" | "error">;
      errorCode: CameraErrorCode;
      rawErrorName?: string;
      rawErrorMessage?: string;
      /** English fallback for logs/tests; UI prefers `errorCode` + i18n. */
      message: string;
    };

export type MediaDeviceDiagnostics = {
  cameraPermission: PermissionState | "unsupported";
  micPermission: PermissionState | "unsupported";
  cameras: string[];
  mics: string[];
};

export function isCameraApiAvailable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof HTMLCanvasElement !== "undefined"
  );
}

export function extractCameraErrorDetails(error: unknown): {
  name: string;
  message: string;
} {
  if (typeof error !== "object" || error === null) {
    return { name: "", message: "" };
  }
  const errObj = error as { name?: unknown; message?: unknown };
  return {
    name: errObj.name ? String(errObj.name) : "",
    message: errObj.message ? String(errObj.message) : "",
  };
}

export function describeCameraError(error: unknown): {
  state: Extract<CameraSessionState, "denied" | "unavailable" | "error">;
  errorCode: CameraErrorCode;
  rawErrorName: string;
  rawErrorMessage: string;
  message: string;
} {
  const { name, message: rawErrorMessage } = extractCameraErrorDetails(error);

  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return {
        state: "denied",
        errorCode: "denied",
        rawErrorName: name,
        rawErrorMessage,
        message:
          "Camera permission was denied. Allow AskOrAct Desktop in System Settings, then turn the camera back on.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return {
        state: "unavailable",
        errorCode: "notFound",
        rawErrorName: name,
        rawErrorMessage,
        message: "No camera was found on this workstation.",
      };
    case "NotReadableError":
    case "TrackStartError":
      return {
        state: "error",
        errorCode: "inUse",
        rawErrorName: name,
        rawErrorMessage,
        message: "The camera could not be opened. Another application may be using it.",
      };
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return {
        state: "error",
        errorCode: "overconstrained",
        rawErrorName: name,
        rawErrorMessage,
        message: "No camera matched the requested preview settings.",
      };
    case "SecurityError":
      return {
        state: "denied",
        errorCode: "security",
        rawErrorName: name,
        rawErrorMessage,
        message: "Camera access is blocked in this runtime. Use the desktop app or localhost preview.",
      };
    default:
      return {
        state: "error",
        errorCode: "generic",
        rawErrorName: name || "UnknownError",
        rawErrorMessage,
        message: "Camera preview failed. Check device connection and permissions.",
      };
  }
}

/**
 * Camera may auto-start on load (hospital-style sensing) or via an explicit control.
 * Vision/API upload still requires a separate confirmed action (not ambient upload).
 */
export function canStartCamera(opts: {
  state: CameraSessionState;
  userGesture?: boolean;
  allowAutoStart?: boolean;
}): boolean {
  const allowed = Boolean(opts.userGesture || opts.allowAutoStart);
  return allowed && (opts.state === "off" || opts.state === "error" || opts.state === "denied");
}

export function canStopCamera(opts: {
  state: CameraSessionState;
  userGesture: boolean;
}): boolean {
  return opts.userGesture && (opts.state === "live" || opts.state === "requesting");
}

export function canCaptureStill(opts: {
  state: CameraSessionState;
  hasLiveStream: boolean;
}): boolean {
  return opts.state === "live" && opts.hasLiveStream;
}

/** Explicit vision/API send stays gated; local-only builds refuse uploads. */
export function canSendFrameToVisionApi(opts: {
  userConfirmedNonSensitive: boolean;
  explicitSendAction: boolean;
  visionUploadEnabled: boolean;
}): boolean {
  return (
    opts.visionUploadEnabled &&
    opts.userConfirmedNonSensitive &&
    opts.explicitSendAction
  );
}

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => {
    track.stop();
  });
}

const PREFERRED_VIDEO_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: "user",
    width: { ideal: 960 },
    height: { ideal: 540 },
  },
};

const BASIC_VIDEO_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: true,
};

/** Delays used when the WebView2 permission grant is still racing the first request. */
const CAMERA_RETRY_DELAYS_MS = [250, 600, 1200] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Only the permission race is auto-retried; device-busy errors surface immediately with Retry. */
function isRetryableCameraFailure(name: string): boolean {
  return name === "NotAllowedError" || name === "PermissionDeniedError";
}

async function requestCameraOnce(
  constraints: MediaStreamConstraints,
): Promise<CameraStartResult> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const activeDeviceLabel = stream.getVideoTracks()[0]?.label || undefined;
    return { ok: true, stream, activeDeviceLabel };
  } catch (error) {
    const described = describeCameraError(error);
    return {
      ok: false,
      state: described.state,
      errorCode: described.errorCode,
      rawErrorName: described.rawErrorName,
      rawErrorMessage: described.rawErrorMessage,
      message: described.message,
    };
  }
}

export async function startCameraStream(): Promise<CameraStartResult> {
  if (!isCameraApiAvailable()) {
    return {
      ok: false,
      state: "unavailable",
      errorCode: "unavailable",
      rawErrorName: "Unavailable",
      rawErrorMessage: "navigator.mediaDevices.getUserMedia is not available",
      message:
        "Camera preview is unavailable in this runtime. Use AskOrAct Desktop or a localhost browser preview.",
    };
  }

  let lastFailure: Extract<CameraStartResult, { ok: false }> | null = null;

  for (let attempt = 0; attempt <= CAMERA_RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) {
      await sleep(CAMERA_RETRY_DELAYS_MS[attempt - 1]);
    }

    let result = await requestCameraOnce(PREFERRED_VIDEO_CONSTRAINTS);
    if (
      !result.ok &&
      (result.rawErrorName === "OverconstrainedError" ||
        result.rawErrorName === "ConstraintNotSatisfiedError" ||
        result.rawErrorName === "NotFoundError")
    ) {
      result = await requestCameraOnce(BASIC_VIDEO_CONSTRAINTS);
    }

    if (result.ok) {
      return result;
    }

    lastFailure = result;
    console.warn("[camera] getUserMedia failed", {
      attempt: attempt + 1,
      errorName: result.rawErrorName,
      errorMessage: result.rawErrorMessage,
    });

    if (!isRetryableCameraFailure(result.rawErrorName ?? "")) {
      break;
    }
  }

  return (
    lastFailure ?? {
      ok: false,
      state: "error",
      errorCode: "generic",
      rawErrorName: "UnknownError",
      rawErrorMessage: "",
      message: "Camera preview failed. Check device connection and permissions.",
    }
  );
}

async function queryPermissionState(
  name: "camera" | "microphone",
): Promise<PermissionState | "unsupported"> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unsupported";
  }
  try {
    const result = await navigator.permissions.query({
      name: name as PermissionName,
    });
    return result.state;
  } catch {
    return "unsupported";
  }
}

export async function probeMediaDeviceDiagnostics(): Promise<MediaDeviceDiagnostics> {
  const [cameraPermission, micPermission] = await Promise.all([
    queryPermissionState("camera"),
    queryPermissionState("microphone"),
  ]);

  const cameras: string[] = [];
  const mics: string[] = [];
  if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      for (const dev of devices) {
        const label = dev.label?.trim();
        if (dev.kind === "videoinput") {
          cameras.push(label || `Camera (${cameras.length + 1})`);
        } else if (dev.kind === "audioinput") {
          mics.push(label || `Microphone (${mics.length + 1})`);
        }
      }
    } catch {
      // Leave empty if enumeration is blocked.
    }
  }

  return {
    cameraPermission,
    micPermission,
    cameras,
    mics,
  };
}

/**
 * Lightweight local heuristics for Paper 4-style noisy-input → recapture cues.
 * Not a clinical quality model; recommendations remain display-only.
 */
export function analyzeFrameQuality(
  imageData: ImageData,
  capturedAt = Date.now(),
): CameraQualityCue {
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  if (pixelCount === 0 || data.length < pixelCount * 4) {
    return buildCue("blurry", 0, capturedAt);
  }

  let sum = 0;
  let sumSq = 0;
  let laplacianAcc = 0;
  let sampleCount = 0;
  const stride = Math.max(1, Math.floor(Math.sqrt(pixelCount) / 48));

  for (let y = 1; y < height - 1; y += stride) {
    for (let x = 1; x < width - 1; x += stride) {
      const i = (y * width + x) * 4;
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += gray;
      sumSq += gray * gray;
      sampleCount += 1;

      const left = grayAt(data, width, x - 1, y);
      const right = grayAt(data, width, x + 1, y);
      const up = grayAt(data, width, x, y - 1);
      const down = grayAt(data, width, x, y + 1);
      const center = gray;
      const lap = Math.abs(4 * center - left - right - up - down);
      laplacianAcc += lap;
    }
  }

  if (sampleCount === 0) {
    return buildCue("blurry", 0, capturedAt);
  }

  const mean = sum / sampleCount;
  const variance = Math.max(0, sumSq / sampleCount - mean * mean);
  const contrast = Math.sqrt(variance);
  const sharpness = laplacianAcc / sampleCount;
  const normalizedSharpness = Math.min(1, sharpness / 28);
  const normalizedContrast = Math.min(1, contrast / 55);
  const score = Number((0.65 * normalizedSharpness + 0.35 * normalizedContrast).toFixed(3));

  let level: CameraQualityLevel = "ok";
  if (mean < 28) {
    level = "too_dark";
  } else if (mean > 230) {
    level = "too_bright";
  } else if (contrast < 14) {
    level = "low_contrast";
  } else if (sharpness < 8 || score < 0.28) {
    level = "blurry";
  }

  return buildCue(level, score, capturedAt);
}

function grayAt(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  const i = (y * width + x) * 4;
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

function buildCue(
  level: CameraQualityLevel,
  score: number,
  capturedAt: number,
): CameraQualityCue {
  const labels: Record<CameraQualityLevel, string> = {
    ok: "Frame looks usable",
    low_contrast: "Low contrast — consider recapture",
    blurry: "Blurry / soft — consider recapture",
    too_dark: "Too dark — consider recapture",
    too_bright: "Too bright — consider recapture",
  };
  return {
    level,
    score,
    label: labels[level],
    suggestRecapture: level !== "ok",
    capturedAt,
    retention: "local_memory_only",
  };
}

export function captureStillFromVideo(
  video: HTMLVideoElement,
  maxWidth = 640,
): CameraStillFrame | null {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) {
    return null;
  }

  const scale = Math.min(1, maxWidth / sourceWidth);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }
  context.drawImage(video, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  const capturedAt = Date.now();
  const quality = analyzeFrameQuality(imageData, capturedAt);
  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.72),
    width,
    height,
    capturedAt,
    quality,
  };
}

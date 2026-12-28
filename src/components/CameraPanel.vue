<script setup lang="ts">
import { isTauri } from "@tauri-apps/api/core";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  cameraErrorMessage,
  cameraQualityLabel,
  cameraShortErrorMessage,
  cameraStateLabel,
  type CameraErrorCode,
} from "../i18n";
import {
  canCaptureStill,
  canStartCamera,
  canStopCamera,
  captureStillFromVideo,
  startCameraStream,
  stopMediaStream,
} from "../services/camera";
import {
  createCameraOwnerCoordinator,
  type CameraOwnerCoordinator,
} from "../services/cameraOwner";
import {
  readEnvCaptureSurface,
  resolveCaptureSurface,
  shouldAutoStartCamera,
  type CaptureSurface,
} from "../services/captureSurface";
import { openPrivacySettings } from "../services/voice";
import type {
  CameraQualityCue,
  CameraSessionState,
  CameraStillFrame,
} from "../types/camera";

export type CameraDiagnosticsEvent = {
  state: CameraSessionState;
  errorCode: CameraErrorCode | null;
  rawErrorName: string;
  rawErrorMessage: string;
  activeDeviceLabel: string;
};

const props = withDefaults(
  defineProps<{
    /** Hospital-style: open camera on mount when permission allows. */
    autoStart?: boolean;
    /** Compact circular preview for the transcript column. */
    variant?: "circle" | "panel";
    enablePeriodicSnapshots?: boolean;
    snapshotIntervalMs?: number;
  }>(),
  {
    autoStart: true,
    variant: "circle",
    enablePeriodicSnapshots: true,
    snapshotIntervalMs: 8_000,
  },
);

const emit = defineEmits<{
  qualityCue: [cue: CameraQualityCue | null];
  stateChange: [state: CameraSessionState];
  diagnostics: [info: CameraDiagnosticsEvent];
  captured: [dataUrl: string];
}>();

const { t } = useI18n();
const nativeApp = isTauri();
const captureSurface: CaptureSurface = resolveCaptureSurface({
  isTauri: nativeApp,
  envSurface: readEnvCaptureSurface(),
});
const autoStartEnabled = computed(
  () => props.autoStart && shouldAutoStartCamera(captureSurface),
);
const state = ref<CameraSessionState>("off");
const errorCode = ref<CameraErrorCode | null>(null);
const rawErrorName = ref("");
const rawErrorMessage = ref("");
const activeDeviceLabel = ref("");
const captureFailed = ref(false);
const streamEnded = ref(false);
const peerHoldingCamera = ref(false);
const videoRef = ref<HTMLVideoElement | null>(null);
const lastStill = ref<CameraStillFrame | null>(null);
const streamRef = ref<MediaStream | null>(null);
let snapshotTimer: ReturnType<typeof setInterval> | undefined;
let mounted = true;
let cameraOwner: CameraOwnerCoordinator | null = null;

const statusLabel = computed(() => cameraStateLabel(t, state.value));
const errorMessage = computed(() => {
  if (captureFailed.value) {
    return t("camera.captureFailed");
  }
  if (streamEnded.value) {
    return t("camera.streamEnded");
  }
  if (!errorCode.value) {
    return "";
  }
  return props.variant === "circle"
    ? cameraShortErrorMessage(t, errorCode.value)
    : cameraErrorMessage(t, errorCode.value);
});
const inUseTip = computed(() => {
  if (errorCode.value !== "inUse") {
    return "";
  }
  if (peerHoldingCamera.value || captureSurface !== "tauri") {
    return t("camera.tips.closeBrowserPreview");
  }
  return t("camera.tips.closeBrowserPreview");
});
const sharedSurfaceTip = computed(() => {
  if (captureSurface !== "browser-shared" || state.value === "live") {
    return "";
  }
  return t("camera.tips.useNativeWindow");
});
const qualityLabelText = computed(() =>
  lastStill.value ? cameraQualityLabel(t, lastStill.value.quality.level) : "",
);
const previewActive = computed(() => state.value === "live");
const startEnabled = computed(() =>
  canStartCamera({ state: state.value, userGesture: true }),
);
const stopEnabled = computed(() =>
  canStopCamera({ state: state.value, userGesture: true }),
);
const captureEnabled = computed(() =>
  canCaptureStill({
    state: state.value,
    hasLiveStream: Boolean(streamRef.value),
  }),
);
const showErrorBanner = computed(
  () =>
    Boolean(errorMessage.value) &&
    (props.variant === "panel" ||
      state.value === "denied" ||
      state.value === "error" ||
      state.value === "unavailable"),
);
const showOpenSettingsButton = computed(
  () =>
    nativeApp &&
    (state.value === "denied" || errorCode.value === "inUse"),
);
const isRetryState = computed(
  () => state.value === "error" || state.value === "denied",
);

const liveStatusText = computed(() => {
  switch (state.value) {
    case "requesting":
      return t("camera.requesting");
    case "live":
      return t("camera.on");
    case "denied":
      return t("camera.denied");
    case "unavailable":
      return t("camera.unavailable");
    case "error":
      return t("camera.error");
    default:
      return t("camera.off");
  }
});

function emitDiagnostics() {
  emit("diagnostics", {
    state: state.value,
    errorCode: errorCode.value,
    rawErrorName: rawErrorName.value,
    rawErrorMessage: rawErrorMessage.value,
    activeDeviceLabel: activeDeviceLabel.value,
  });
}

watch(state, (next) => {
  emit("stateChange", next);
  emitDiagnostics();
});

watch([errorCode, rawErrorName, activeDeviceLabel], () => {
  emitDiagnostics();
});

watch(
  () => lastStill.value?.quality ?? null,
  (cue) => {
    emit("qualityCue", cue);
  },
);

onMounted(() => {
  cameraOwner = createCameraOwnerCoordinator({
    surface: captureSurface,
    onYieldRequest: () => {
      if (!mounted) {
        return;
      }
      clearSnapshotTimer();
      teardownStream();
      cameraOwner?.release();
      if (state.value === "live" || state.value === "requesting") {
        state.value = "off";
        errorCode.value = null;
      }
    },
    onPeerHoldingChange: (holding) => {
      peerHoldingCamera.value = holding;
    },
  });
  emitDiagnostics();
  if (autoStartEnabled.value) {
    void startCamera({ allowAutoStart: true });
  }
});

onUnmounted(() => {
  mounted = false;
  clearSnapshotTimer();
  teardownStream();
  cameraOwner?.release();
  cameraOwner?.dispose();
  cameraOwner = null;
});

function clearSnapshotTimer() {
  if (snapshotTimer !== undefined) {
    clearInterval(snapshotTimer);
    snapshotTimer = undefined;
  }
}

function teardownStream() {
  stopMediaStream(streamRef.value);
  streamRef.value = null;
  if (videoRef.value) {
    videoRef.value.srcObject = null;
  }
}

function attachStream(stream: MediaStream) {
  streamRef.value = stream;
  const videoTrack = stream.getVideoTracks()[0];
  if (videoTrack) {
    if (videoTrack.label) {
      activeDeviceLabel.value = videoTrack.label;
    }
    videoTrack.addEventListener("ended", () => {
      if (!mounted || state.value !== "live") {
        return;
      }
      clearSnapshotTimer();
      teardownStream();
      streamEnded.value = true;
      errorCode.value = "generic";
      rawErrorName.value = "TrackEnded";
      rawErrorMessage.value = "Video track ended";
      state.value = "error";
    });
  }
  const video = videoRef.value;
  if (!video) {
    return;
  }
  video.srcObject = stream;
  void video.play()?.catch(() => {
    // Autoplay with muted video is usually allowed; surface failures via stop.
  });
}

function takeSnapshot() {
  const video = videoRef.value;
  if (!video || !captureEnabled.value) {
    return;
  }
  const still = captureStillFromVideo(video);
  if (!still) {
    captureFailed.value = true;
    return;
  }
  lastStill.value = still;
  captureFailed.value = false;
  errorCode.value = null;
}

/** The user pressed Capture: keep one frame and hand it to the conversation. */
function captureForUser() {
  takeSnapshot();
  if (lastStill.value && !captureFailed.value) {
    emit("captured", lastStill.value.dataUrl);
  }
}

function startPeriodicSnapshots() {
  clearSnapshotTimer();
  if (!props.enablePeriodicSnapshots) {
    return;
  }
  snapshotTimer = setInterval(() => {
    if (state.value === "live") {
      takeSnapshot();
    }
  }, Math.max(4_000, props.snapshotIntervalMs));
}

async function startCamera(opts: { allowAutoStart?: boolean } = {}) {
  if (
    !canStartCamera({
      state: state.value,
      userGesture: !opts.allowAutoStart,
      allowAutoStart: opts.allowAutoStart,
    })
  ) {
    return;
  }
  errorCode.value = null;
  rawErrorName.value = "";
  rawErrorMessage.value = "";
  captureFailed.value = false;
  streamEnded.value = false;
  state.value = "requesting";
  teardownStream();
  clearSnapshotTimer();
  cameraOwner?.requestYieldFromPeers();

  const result = await startCameraStream();
  if (!mounted) {
    if (result.ok) {
      stopMediaStream(result.stream);
    }
    return;
  }
  if (!result.ok) {
    errorCode.value = result.errorCode;
    rawErrorName.value = result.rawErrorName ?? "";
    rawErrorMessage.value = result.rawErrorMessage ?? "";
    state.value = result.state;
    cameraOwner?.release();
    emit("qualityCue", null);
    return;
  }

  if (result.activeDeviceLabel) {
    activeDeviceLabel.value = result.activeDeviceLabel;
  }
  attachStream(result.stream);
  state.value = "live";
  cameraOwner?.claim();
  cameraOwner?.announce(true);
  window.setTimeout(() => {
    if (state.value === "live" && mounted) {
      takeSnapshot();
      startPeriodicSnapshots();
    }
  }, 350);
}

function stopCamera() {
  if (!canStopCamera({ state: state.value, userGesture: true })) {
    return;
  }
  clearSnapshotTimer();
  teardownStream();
  cameraOwner?.release();
  cameraOwner?.announce(false);
  state.value = "off";
  errorCode.value = null;
  rawErrorName.value = "";
  rawErrorMessage.value = "";
  captureFailed.value = false;
  streamEnded.value = false;
}

function clearStill() {
  lastStill.value = null;
  emit("qualityCue", null);
}

async function openCameraSettings() {
  try {
    await openPrivacySettings("camera");
  } catch {
    // Ignore if unavailable outside desktop OS.
  }
}

defineExpose({
  retryCamera: () => startCamera(),
});
</script>

<template>
  <section
    class="camera-panel"
    :class="variant === 'circle' ? 'camera-panel-circle max-w-full' : 'shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'"
    aria-labelledby="camera-title"
  >
    <div v-if="variant === 'panel'" class="mb-3 flex items-start justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          {{ t("camera.workstation") }}
        </p>
        <h2 id="camera-title" class="text-base font-bold tracking-tight text-slate-900">
          {{ t("camera.livePreview") }}
        </h2>
      </div>
      <span
        class="rounded-full border px-2.5 py-1 text-[0.68rem] font-bold"
        :class="
          previewActive
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-slate-200 bg-slate-50 text-slate-600'
        "
      >
        {{ previewActive ? t("camera.live") : statusLabel }}
      </span>
    </div>

    <div
      class="flex min-w-0 flex-col items-center"
      :class="variant === 'circle' ? 'gap-1 short:gap-0.5' : 'gap-3'"
    >
      <div
        class="relative overflow-hidden border border-slate-200 bg-slate-950"
        :class="
          variant === 'circle'
            ? 'camera-circle shrink-0 rounded-full shadow-sm ring-2 ring-cyan-800/20'
            : 'w-full min-w-0 rounded-lg'
        "
        data-testid="camera-preview"
      >
        <h2 v-if="variant === 'circle'" id="camera-title" class="sr-only">{{ t("camera.title") }}</h2>
        <video
          ref="videoRef"
          class="h-full w-full object-cover"
          :class="[
            variant === 'circle' ? 'absolute inset-0 h-full w-full' : 'h-36 w-full sm:h-40',
            previewActive ? 'opacity-100' : 'opacity-0 absolute inset-0',
          ]"
          playsinline
          muted
          autoplay
          :aria-label="t('camera.previewAria')"
        ></video>
        <div
          v-if="!previewActive"
          class="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-2 text-center"
          :class="variant === 'circle' ? 'absolute inset-0' : 'h-36 sm:h-40'"
          role="img"
          :aria-label="statusLabel"
        >
          <p
            class="mb-0 font-semibold text-slate-100"
            :class="variant === 'circle' ? 'text-[0.62rem] leading-3' : 'text-xs sm:text-sm'"
          >
            {{ statusLabel }}
          </p>
          <p
            v-if="state === 'denied' || state === 'unavailable'"
            class="mb-0 px-1 text-[0.55rem] leading-3 text-slate-400"
          >
            {{ state === "denied" ? t("camera.permissionNeeded") : t("camera.noCameraFound") }}
          </p>
        </div>
        <span
          v-if="previewActive"
          class="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/55 px-1.5 py-0.5 text-[0.55rem] font-semibold tracking-wide text-white"
        >
          {{ t("camera.live") }}
        </span>
      </div>

      <p
        v-if="variant === 'panel'"
        class="mb-0 text-center text-xs font-semibold text-slate-700"
        role="status"
        aria-live="polite"
      >
        {{ liveStatusText }}
      </p>
      <p
        v-else
        class="sr-only"
        role="status"
        aria-live="polite"
      >
        {{ liveStatusText }}
      </p>

      <p
        v-if="showErrorBanner"
        class="mb-0 max-w-full rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-center text-rose-900"
        :class="variant === 'circle' ? 'max-w-[26rem] text-[0.68rem] leading-4' : 'max-w-sm px-3 py-2 text-xs'"
        role="alert"
        data-testid="camera-error-message"
      >
        {{ errorMessage }}
      </p>
      <p
        v-if="showErrorBanner && inUseTip"
        class="mb-0 max-w-full text-center text-slate-600"
        :class="variant === 'circle' ? 'max-w-[26rem] text-[0.62rem] leading-4' : 'max-w-sm text-xs'"
        data-testid="camera-in-use-tip"
      >
        {{ inUseTip }}
      </p>
      <p
        v-else-if="sharedSurfaceTip"
        class="mb-0 max-w-full text-center text-slate-600"
        :class="variant === 'circle' ? 'max-w-[26rem] text-[0.62rem] leading-4' : 'max-w-sm text-xs'"
        data-testid="camera-shared-surface-tip"
      >
        {{ sharedSurfaceTip }}
      </p>

      <div class="flex flex-wrap justify-center gap-1.5">
        <button
          v-if="stopEnabled"
          class="rounded-md border border-rose-300 bg-rose-50 px-2.5 font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          :class="variant === 'circle' ? 'min-h-8 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          data-testid="stop-camera"
          @click="stopCamera"
        >
          {{ t("camera.stop") }}
        </button>
        <button
          v-else
          class="rounded-md bg-cyan-900 font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          :class="variant === 'circle' ? 'min-h-8 px-2.5 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          :disabled="!startEnabled || state === 'requesting'"
          data-testid="start-camera"
          @click="startCamera()"
        >
          {{
            state === "requesting"
              ? t("camera.starting")
              : isRetryState
                ? t("camera.retry")
                : t("camera.turnOn")
          }}
        </button>
        <button
          v-if="showOpenSettingsButton"
          class="rounded-md border border-slate-300 bg-white font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          :class="variant === 'circle' ? 'min-h-8 px-2.5 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          data-testid="open-camera-settings"
          @click="openCameraSettings"
        >
          {{ t("camera.openSettings") }}
        </button>
        <button
          v-if="variant === 'panel' || state === 'live'"
          class="rounded-md bg-cyan-900 font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          :class="variant === 'circle' ? 'min-h-8 px-2.5 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          :disabled="!captureEnabled"
          data-testid="capture-picture"
          @click="captureForUser"
        >
          {{ t("camera.captureStill") }}
        </button>
      </div>

      <div
        v-if="lastStill && variant === 'panel'"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3"
        :aria-label="t('camera.stillAria')"
      >
        <div class="mb-2 flex items-start justify-between gap-2">
          <div>
            <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-cyan-800">
              {{ t("camera.localStill") }}
            </p>
            <p class="mb-0 mt-1 text-xs font-semibold text-slate-800">
              {{ qualityLabelText }}
            </p>
          </div>
          <button
            class="min-h-9 rounded-md px-2 text-xs font-bold text-slate-600 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            type="button"
            @click="clearStill"
          >
            {{ t("camera.clearStill") }}
          </button>
        </div>
        <img
          :src="lastStill.dataUrl"
          :alt="t('camera.stillAlt')"
          class="mb-2 max-h-28 w-full rounded-md object-cover"
        />
        <p class="mb-0 text-[0.7rem] leading-4 text-slate-500">
          {{ t("camera.framesStayLocal") }}
        </p>
      </div>
    </div>
  </section>
</template>

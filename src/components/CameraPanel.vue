<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  canCaptureStill,
  canStartCamera,
  canStopCamera,
  captureStillFromVideo,
  startCameraStream,
  stopMediaStream,
} from "../services/camera";
import {
  CAMERA_STATE_LABELS,
  type CameraQualityCue,
  type CameraSessionState,
  type CameraStillFrame,
} from "../types/camera";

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
}>();

const state = ref<CameraSessionState>("off");
const errorMessage = ref("");
const videoRef = ref<HTMLVideoElement | null>(null);
const lastStill = ref<CameraStillFrame | null>(null);
const streamRef = ref<MediaStream | null>(null);
let snapshotTimer: ReturnType<typeof setInterval> | undefined;
let mounted = true;

const statusLabel = computed(() => CAMERA_STATE_LABELS[state.value]);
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

watch(state, (next) => {
  emit("stateChange", next);
});

watch(
  () => lastStill.value?.quality ?? null,
  (cue) => {
    emit("qualityCue", cue);
  },
);

onMounted(() => {
  if (props.autoStart) {
    void startCamera({ allowAutoStart: true });
  }
});

onUnmounted(() => {
  mounted = false;
  clearSnapshotTimer();
  teardownStream();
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
  const video = videoRef.value;
  if (!video) {
    return;
  }
  video.srcObject = stream;
  void video.play().catch(() => {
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
    errorMessage.value = "Could not capture a still frame from the live preview.";
    return;
  }
  lastStill.value = still;
  errorMessage.value = "";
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
  errorMessage.value = "";
  state.value = "requesting";
  teardownStream();
  clearSnapshotTimer();

  const result = await startCameraStream();
  if (!mounted) {
    if (result.ok) {
      stopMediaStream(result.stream);
    }
    return;
  }
  if (!result.ok) {
    state.value = result.state;
    errorMessage.value = result.message;
    emit("qualityCue", null);
    return;
  }

  attachStream(result.stream);
  state.value = "live";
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
  state.value = "off";
  errorMessage.value = "";
}

function clearStill() {
  lastStill.value = null;
  emit("qualityCue", null);
}
</script>

<template>
  <section
    class="camera-panel"
    :class="variant === 'circle' ? 'camera-panel-circle' : 'shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5'"
    aria-labelledby="camera-title"
  >
    <div v-if="variant === 'panel'" class="mb-3 flex items-start justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Workstation camera
        </p>
        <h2 id="camera-title" class="text-base font-bold tracking-tight text-slate-900">
          Live preview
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
        {{ previewActive ? "Live" : statusLabel }}
      </span>
    </div>

    <div
      class="flex flex-col items-center"
      :class="variant === 'circle' ? 'gap-1.5' : 'gap-3'"
    >
      <div
        class="relative overflow-hidden border border-slate-200 bg-slate-950"
        :class="
          variant === 'circle'
            ? 'h-24 w-24 rounded-full shadow-sm ring-2 ring-cyan-800/20 sm:h-28 sm:w-28'
            : 'w-full rounded-lg'
        "
      >
        <h2 v-if="variant === 'circle'" id="camera-title" class="sr-only">Live camera</h2>
        <video
          ref="videoRef"
          class="h-full w-full object-cover"
          :class="[
            variant === 'circle' ? 'h-24 w-24 sm:h-28 sm:w-28' : 'h-36 w-full sm:h-40',
            previewActive ? 'opacity-100' : 'opacity-0 absolute inset-0',
          ]"
          playsinline
          muted
          autoplay
          aria-label="Live workstation camera preview"
        ></video>
        <div
          v-if="!previewActive"
          class="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-2 text-center"
          :class="variant === 'circle' ? 'h-24 w-24 sm:h-28 sm:w-28' : 'h-36 sm:h-40'"
          role="img"
          :aria-label="statusLabel"
        >
          <p
            class="mb-0 font-semibold text-slate-100"
            :class="variant === 'circle' ? 'text-[0.65rem]' : 'text-xs sm:text-sm'"
          >
            {{ statusLabel }}
          </p>
          <p
            v-if="state === 'denied' || state === 'unavailable'"
            class="mb-0 px-1 text-[0.6rem] leading-3 text-slate-400"
          >
            {{ state === "denied" ? "Permission needed" : "No camera found" }}
          </p>
        </div>
        <span
          v-if="previewActive"
          class="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/55 px-1.5 py-0.5 text-[0.55rem] font-semibold tracking-wide text-white"
        >
          Live
        </span>
      </div>

      <p
        v-if="variant === 'panel'"
        class="mb-0 text-center text-xs font-semibold text-slate-700"
        role="status"
        aria-live="polite"
      >
        {{
          state === "requesting"
            ? "Requesting camera…"
            : state === "live"
              ? "Camera on"
              : state === "denied"
                ? "Camera permission denied"
                : state === "unavailable"
                  ? "No camera available"
                  : state === "error"
                    ? "Camera unavailable"
                    : "Camera off"
        }}
      </p>
      <p
        v-else
        class="sr-only"
        role="status"
        aria-live="polite"
      >
        {{
          state === "requesting"
            ? "Requesting camera…"
            : state === "live"
              ? "Camera on"
              : state === "denied"
                ? "Camera permission denied"
                : state === "unavailable"
                  ? "No camera available"
                  : state === "error"
                    ? "Camera unavailable"
                    : "Camera off"
        }}
      </p>

      <p
        v-if="errorMessage"
        class="mb-0 max-w-sm rounded-md bg-rose-50 px-3 py-2 text-center text-xs text-rose-800"
        role="alert"
      >
        {{ errorMessage }}
      </p>

      <div class="flex flex-wrap justify-center gap-1.5">
        <button
          v-if="stopEnabled"
          class="rounded-md border border-rose-300 bg-rose-50 px-2.5 font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          :class="variant === 'circle' ? 'min-h-8 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          @click="stopCamera"
        >
          Stop camera
        </button>
        <button
          v-else
          class="rounded-md bg-cyan-900 font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          :class="variant === 'circle' ? 'min-h-8 px-2.5 text-[0.65rem]' : 'min-h-10 px-3 py-2 text-xs'"
          type="button"
          :disabled="!startEnabled || state === 'requesting'"
          @click="startCamera()"
        >
          {{ state === "requesting" ? "Starting…" : "Turn camera on" }}
        </button>
        <button
          v-if="variant === 'panel' || lastStill"
          class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          :disabled="!captureEnabled"
          @click="takeSnapshot"
        >
          Capture still
        </button>
      </div>

      <div
        v-if="lastStill && variant === 'panel'"
        class="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-3"
        aria-label="Latest local still frame"
      >
        <div class="mb-2 flex items-start justify-between gap-2">
          <div>
            <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-cyan-800">
              Local still
            </p>
            <p class="mb-0 mt-1 text-xs font-semibold text-slate-800">
              {{ lastStill.quality.label }}
            </p>
          </div>
          <button
            class="min-h-9 rounded-md px-2 text-xs font-bold text-slate-600 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            type="button"
            @click="clearStill"
          >
            Clear still
          </button>
        </div>
        <img
          :src="lastStill.dataUrl"
          alt="Captured workstation still kept in local memory only"
          class="mb-2 max-h-28 w-full rounded-md object-cover"
        />
        <p class="mb-0 text-[0.7rem] leading-4 text-slate-500">
          Frames stay in memory · vision upload is not enabled
        </p>
      </div>
    </div>
  </section>
</template>

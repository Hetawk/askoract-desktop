<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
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
    /** When true, take infrequent local snapshots for quality cues while live. */
    enablePeriodicSnapshots?: boolean;
    snapshotIntervalMs?: number;
  }>(),
  {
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
const visionConsent = ref(false);
const streamRef = ref<MediaStream | null>(null);
let snapshotTimer: ReturnType<typeof setInterval> | undefined;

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

onUnmounted(() => {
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

async function startCamera() {
  if (!canStartCamera({ state: state.value, userGesture: true })) {
    return;
  }
  errorMessage.value = "";
  visionConsent.value = false;
  state.value = "requesting";
  teardownStream();
  clearSnapshotTimer();

  const result = await startCameraStream();
  if (!result.ok) {
    state.value = result.state;
    errorMessage.value = result.message;
    emit("qualityCue", null);
    return;
  }

  attachStream(result.stream);
  state.value = "live";
  // One immediate local cue, then low-rate refresh while live.
  window.setTimeout(() => {
    if (state.value === "live") {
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
  // Keep last still + quality cue for Review until the user clears or restarts.
}

function clearStill() {
  lastStill.value = null;
  visionConsent.value = false;
  emit("qualityCue", null);
}
</script>

<template>
  <section
    class="shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    aria-labelledby="camera-title"
  >
    <div class="mb-3 flex items-start justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Workstation camera
        </p>
        <h2 id="camera-title" class="text-base font-bold tracking-tight text-slate-900">
          Look-at preview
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
        {{ previewActive ? "Live · local only" : "Off until started" }}
      </span>
    </div>

    <div
      class="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-950"
      :class="previewActive ? 'ring-2 ring-cyan-700/40' : ''"
    >
      <video
        ref="videoRef"
        class="h-36 w-full object-cover sm:h-40"
        :class="previewActive ? 'opacity-100' : 'opacity-0 absolute inset-0'"
        playsinline
        muted
        autoplay
        aria-label="Live workstation camera preview"
      ></video>
      <div
        v-if="!previewActive"
        class="flex h-36 w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 px-4 text-center sm:h-40"
        role="img"
        :aria-label="statusLabel"
      >
        <p class="mb-0 text-sm font-semibold text-slate-100">{{ statusLabel }}</p>
        <p class="mb-0 text-xs text-slate-400">
          Preview stays on this device. Never ambient — start only when you need it.
        </p>
      </div>
      <p
        v-if="previewActive"
        class="pointer-events-none absolute bottom-2 left-2 mb-0 rounded bg-black/55 px-2 py-1 text-[0.65rem] font-semibold text-white"
      >
        Synthetic / local demo · no silent upload
      </p>
    </div>

    <p class="mb-0 mt-2 text-sm font-bold text-slate-800" role="status" aria-live="polite">
      {{
        state === "requesting"
          ? "Requesting camera permission…"
          : state === "live"
            ? "Camera live · select Stop camera when finished"
            : state === "denied"
              ? "Camera permission denied"
              : state === "unavailable"
                ? "No camera available on this workstation"
                : state === "error"
                  ? "Camera session unavailable"
                  : "Camera off · ready when you start it"
      }}
    </p>

    <p v-if="errorMessage" class="mb-0 mt-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>

    <div class="mt-3 flex flex-wrap gap-2">
      <button
        v-if="stopEnabled"
        class="min-h-11 flex-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
        type="button"
        @click="stopCamera"
      >
        Stop camera
      </button>
      <button
        v-else
        class="min-h-11 flex-1 rounded-lg bg-cyan-900 px-3 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
        type="button"
        :disabled="!startEnabled || state === 'requesting'"
        @click="startCamera"
      >
        {{ state === "requesting" ? "Starting…" : "Start camera" }}
      </button>
      <button
        class="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        :disabled="!captureEnabled"
        @click="takeSnapshot"
      >
        Capture still
      </button>
    </div>

    <div
      v-if="lastStill"
      class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
      aria-label="Latest local still frame"
    >
      <div class="mb-2 flex items-start justify-between gap-2">
        <div>
          <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-cyan-800">
            Local still · demo cue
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
      <p class="mb-2 text-[0.7rem] leading-4 text-slate-500">
        Simulated evidence only · frames stay in memory · recommendations are not actions
      </p>
      <label class="flex items-start gap-2 text-xs leading-5 text-slate-600">
        <input
          v-model="visionConsent"
          class="mt-0.5"
          type="checkbox"
        />
        <span>
          I confirm this still is synthetic / non-sensitive (required before any future vision
          upload).
        </span>
      </label>
      <button
        class="mt-2 min-h-10 w-full cursor-not-allowed rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-500"
        type="button"
        disabled
        :aria-disabled="true"
        :title="
          visionConsent
            ? 'Vision API upload is not enabled in this build'
            : 'Confirm non-sensitive content first'
        "
      >
        Send frame to vision API (not enabled · local only)
      </button>
    </div>
  </section>
</template>

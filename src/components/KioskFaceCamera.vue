<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

const props = withDefaults(
  defineProps<{
    title?: string;
    status?: string;
    paused?: boolean;
  }>(),
  {
    title: "摄像头",
    status: "",
    paused: false,
  },
);

const emit = defineEmits<{
  faceCaptured: [dataUrl: string];
}>();

const video = ref<HTMLVideoElement | null>(null);
const errorMessage = ref("");
const ready = ref(false);
const starting = ref(false);
let stream: MediaStream | null = null;

function stopStream() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  ready.value = false;
  if (video.value) {
    video.value.srcObject = null;
  }
}

async function getStreamWithRetry(): Promise<MediaStream> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw lastError ?? new Error("camera_unavailable");
}

async function startCamera() {
  errorMessage.value = "";
  starting.value = true;
  try {
    stopStream();
    stream = await getStreamWithRetry();
    if (video.value) {
      video.value.srcObject = stream;
      await video.value.play().catch(() => undefined);
    }
    ready.value = true;
  } catch {
    errorMessage.value = "无法打开摄像头，请检查权限或人工核验。";
  } finally {
    starting.value = false;
  }
}

function captureDataUrl(): string | null {
  const element = video.value;
  if (!element || !element.videoWidth || !element.videoHeight) {
    errorMessage.value = "摄像头画面尚未准备好，请稍后再试。";
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = element.videoWidth;
  canvas.height = element.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    errorMessage.value = "无法读取摄像头画面，请重试。";
    return null;
  }
  context.drawImage(element, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

function captureFace() {
  const dataUrl = captureDataUrl();
  if (dataUrl) {
    emit("faceCaptured", dataUrl);
  }
}

watch(
  () => props.paused,
  (paused) => {
    if (paused) {
      stopStream();
    } else {
      void startCamera();
    }
  },
);

onMounted(() => {
  if (!props.paused) {
    void startCamera();
  }
});

onBeforeUnmount(stopStream);
</script>

<template>
  <section
    class="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
    data-testid="kiosk-face-camera"
    :aria-label="title"
  >
    <div class="relative h-28 w-28 shrink-0 overflow-hidden rounded-full bg-slate-900 ring-2 ring-cyan-800/20 sm:h-32 sm:w-32">
      <video
        ref="video"
        class="absolute inset-0 h-full w-full object-cover"
        autoplay
        muted
        playsinline
      ></video>
      <span
        v-if="!ready"
        class="absolute inset-0 flex items-center justify-center px-2 text-center text-[0.62rem] leading-3 text-slate-300"
      >
        {{ starting ? "正在打开摄像头…" : "摄像头未开启" }}
      </span>
    </div>

    <p v-if="errorMessage" class="mb-0 mt-1 max-w-[18rem] text-center text-[0.68rem] leading-4 text-rose-700" role="alert">
      {{ errorMessage }}
    </p>
    <p v-else-if="status" class="mb-0 mt-1 max-w-[18rem] text-center text-[0.68rem] leading-4 text-slate-600" role="status">
      {{ status }}
    </p>

    <div class="mt-2 flex flex-wrap items-center justify-center gap-1.5">
      <button
        type="button"
        class="min-h-8 rounded-lg bg-cyan-900 px-2.5 text-[0.65rem] font-bold text-white disabled:opacity-60"
        data-testid="kiosk-face-capture"
        :disabled="!ready || starting"
        @click="captureFace"
      >
        拍摄人脸
      </button>
      <button
        type="button"
        class="min-h-8 rounded-lg border border-slate-300 bg-white px-2 text-[0.65rem] font-bold text-slate-700"
        @click="startCamera"
      >
        重新打开
      </button>
      <button
        type="button"
        class="min-h-8 rounded-lg border border-slate-300 bg-white px-2 text-[0.65rem] font-bold text-slate-700"
        @click="stopStream"
      >
        停止
      </button>
    </div>
  </section>
</template>
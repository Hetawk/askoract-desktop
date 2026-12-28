<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";

const props = defineProps<{
  open: boolean;
  title: string;
}>();

const emit = defineEmits<{
  close: [];
  captured: [dataUrl: string];
}>();

const video = ref<HTMLVideoElement | null>(null);
const errorMessage = ref("");
const starting = ref(false);
let stream: MediaStream | null = null;

function stopStream() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  if (video.value) {
    video.value.srcObject = null;
  }
}

async function startCamera() {
  errorMessage.value = "";
  starting.value = true;
  try {
    stopStream();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    if (video.value) {
      video.value.srcObject = stream;
      await video.value.play().catch(() => undefined);
    }
  } catch {
    errorMessage.value =
      "无法打开摄像头。请检查摄像头权限，或改用文件上传。";
  } finally {
    starting.value = false;
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      void startCamera();
    } else {
      stopStream();
    }
  },
  { immediate: true },
);

function capture() {
  const element = video.value;
  if (!element || !element.videoWidth || !element.videoHeight) {
    errorMessage.value = "摄像头画面尚未准备好，请稍后再试。";
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = element.videoWidth;
  canvas.height = element.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    errorMessage.value = "无法读取摄像头画面，请重试。";
    return;
  }
  context.drawImage(element, 0, 0, canvas.width, canvas.height);
  emit("captured", canvas.toDataURL("image/png"));
  stopStream();
  emit("close");
}

function close() {
  stopStream();
  emit("close");
}

onBeforeUnmount(stopStream);
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
  >
    <div class="w-full max-w-2xl rounded-2xl bg-white p-4 shadow-xl">
      <div class="mb-2 flex items-center justify-between gap-3">
        <h2 class="mb-0 text-lg font-bold text-slate-900">{{ title }}</h2>
        <button
          type="button"
          class="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700"
          @click="close"
        >
          取消
        </button>
      </div>

      <div class="overflow-hidden rounded-xl bg-slate-900">
        <video
          ref="video"
          class="mx-auto max-h-[55vh] w-full object-contain"
          autoplay
          muted
          playsinline
        ></video>
      </div>

      <p v-if="starting" class="mb-0 mt-2 text-xs text-slate-500">正在打开摄像头…</p>
      <p v-if="errorMessage" class="mb-0 mt-2 text-sm text-rose-700" role="alert">
        {{ errorMessage }}
      </p>

      <div class="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-11 rounded-xl bg-cyan-900 px-5 text-sm font-bold text-white disabled:opacity-60"
          data-testid="kiosk-camera-capture"
          :disabled="starting || Boolean(errorMessage)"
          @click="capture"
        >
          拍照使用
        </button>
        <button
          type="button"
          class="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
          @click="close"
        >
          取消
        </button>
      </div>
    </div>
  </div>
</template>
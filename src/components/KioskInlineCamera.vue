<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = withDefaults(
  defineProps<{
    title: string;
    targets?: { id: string; label: string }[];
  }>(),
  {
    targets: () => [],
  },
);

const emit = defineEmits<{
  captured: [targetId: string, dataUrl: string];
}>();

const video = ref<HTMLVideoElement | null>(null);
const target = ref(props.targets[0]?.id ?? "");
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
    ready.value = true;
  } catch {
    errorMessage.value =
      "无法打开摄像头。请检查摄像头权限，或直接用下方文件上传。";
  } finally {
    starting.value = false;
  }
}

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
  emit("captured", target.value, canvas.toDataURL("image/png"));
}

onMounted(() => {
  void startCamera();
});

onBeforeUnmount(stopStream);
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-slate-50 p-3"
    data-testid="kiosk-inline-camera"
    :aria-label="title"
  >
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 class="mb-0 text-sm font-bold text-slate-900">{{ title }}</h3>
      <div class="flex items-center gap-2">
        <label
          v-if="targets.length > 0"
          class="flex items-center gap-1 text-xs font-bold text-slate-600"
        >
          拍摄对象
          <select
            v-model="target"
            class="min-h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
          >
            <option v-for="item in targets" :key="item.id" :value="item.id">
              {{ item.label }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="min-h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700"
          @click="startCamera"
        >
          重新打开
        </button>
      </div>
    </div>

    <div class="overflow-hidden rounded-xl bg-slate-900">
      <video
        ref="video"
        class="mx-auto max-h-48 w-full object-contain"
        autoplay
        muted
        playsinline
      ></video>
    </div>

    <p v-if="starting" class="mb-0 mt-1 text-xs text-slate-500">正在打开摄像头…</p>
    <p v-if="errorMessage" class="mb-0 mt-1 text-xs text-rose-700" role="alert">
      {{ errorMessage }}
    </p>

    <div class="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        class="min-h-9 rounded-lg bg-cyan-900 px-3 text-xs font-bold text-white disabled:opacity-60"
        data-testid="kiosk-inline-camera-capture"
        :disabled="!ready || starting"
        @click="capture"
      >
        拍照使用
      </button>
      <button
        type="button"
        class="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
        @click="stopStream"
      >
        停止预览
      </button>
    </div>
  </section>
</template>
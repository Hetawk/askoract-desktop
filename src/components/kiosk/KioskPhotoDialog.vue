<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

/**
 * Take one photo of a document. The camera opens only here, starts and stops
 * by itself, and a patient never sees a technical error.
 */
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; captured: [dataUrl: string] }>();
const { t } = useI18n();

const video = ref<HTMLVideoElement | null>(null);
const state = ref<"starting" | "ready" | "failed">("starting");
let stream: MediaStream | null = null;

function stop() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

async function start() {
  state.value = "starting";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    await nextTick();
    if (video.value) {
      video.value.srcObject = stream;
      await video.value.play().catch(() => undefined);
    }
    state.value = "ready";
  } catch {
    stop();
    state.value = "failed";
  }
}

function take() {
  const element = video.value;
  if (!element?.videoWidth) return;
  const canvas = document.createElement("canvas");
  canvas.width = element.videoWidth;
  canvas.height = element.videoHeight;
  canvas.getContext("2d")?.drawImage(element, 0, 0);
  stop();
  emit("captured", canvas.toDataURL("image/jpeg", 0.85));
}

function close() {
  stop();
  emit("close");
}

watch(
  () => props.open,
  (open) => (open ? void start() : stop()),
  { immediate: true },
);
onBeforeUnmount(stop);

const BUTTON =
  "min-h-16 rounded-2xl px-8 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:opacity-50";
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
    role="dialog"
    aria-modal="true"
    :aria-label="t('kiosk.photo.title')"
    data-testid="kiosk-photo-dialog"
  >
    <div class="w-full max-w-3xl rounded-3xl bg-white p-6 shadow-xl">
      <h2 class="m-0 text-2xl font-bold text-slate-900">{{ t("kiosk.photo.title") }}</h2>
      <p class="m-0 mt-1 text-lg text-slate-600">{{ t("kiosk.photo.hint") }}</p>
      <div class="mt-4 overflow-hidden rounded-2xl bg-slate-900">
        <video v-show="state !== 'failed'" ref="video" class="mx-auto max-h-[50vh] w-full object-contain" muted playsinline />
        <p v-if="state === 'failed'" class="m-0 p-8 text-center text-xl text-white" role="status" data-testid="kiosk-photo-failed">
          {{ t("kiosk.photo.failed") }}
        </p>
      </div>
      <div class="mt-5 flex items-center justify-between gap-3">
        <button type="button" :class="[BUTTON, 'border-2 border-slate-300 bg-white text-slate-800']" data-testid="kiosk-photo-cancel" @click="close">
          {{ t("kiosk.back") }}
        </button>
        <button type="button" :class="[BUTTON, 'bg-cyan-900 text-white']" :disabled="state !== 'ready'" data-testid="kiosk-photo-take" @click="take">
          {{ state === "starting" ? t("kiosk.photo.starting") : t("kiosk.photo.take") }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { isTauri } from "@tauri-apps/api/core";
import { getWhisperModelStatus } from "../services/whisperModel";
import {
  startVoiceCapture,
  startWakeListening,
  stopVoiceCapture,
  stopWakeListening,
  subscribeToVoiceUpdates,
} from "../services/voice";
import type { VoiceUpdate } from "../types/voice";

const props = withDefaults(
  defineProps<{
    modelValue: string;
    label: string;
    placeholder?: string;
    disabled?: boolean;
  }>(),
  {
    placeholder: "",
    disabled: false,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const listening = ref(false);
const wakeActive = ref(false);
const interim = ref("");
const statusMessage = ref("");
let unlisten: (() => void) | undefined;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleWakeResume() {
  if (resumeTimer !== undefined) {
    clearTimeout(resumeTimer);
  }
  resumeTimer = setTimeout(() => {
    resumeTimer = undefined;
    void armWake();
  }, 800);
}

async function armWake() {
  if (!isTauri() || listening.value || props.disabled) {
    return;
  }
  try {
    const model = await getWhisperModelStatus();
    if (!model.installed) {
      statusMessage.value = "本地语音模型未安装；请先安装模型，或手动输入。";
      return;
    }
    if (!unlisten) {
      unlisten = await subscribeToVoiceUpdates(onVoiceUpdate);
    }
    await startWakeListening("Hey Acuract", "whisper-tiny", "zh-CN");
    wakeActive.value = true;
    statusMessage.value = "说「Hey Acuract」开始语音输入";
  } catch {
    wakeActive.value = false;
    statusMessage.value = "语音唤醒启动失败；可点击“语音输入”手动说话。";
  }
}

function appendText(text: string) {
  const cleaned = text.trim();
  if (!cleaned) {
    return;
  }
  const current = props.modelValue.trim();
  emit("update:modelValue", current ? `${current}\n${cleaned}` : cleaned);
}

function onVoiceUpdate(update: VoiceUpdate) {
  if (update.errorCode) {
    statusMessage.value = `语音识别失败：${update.errorCode}`;
    listening.value = false;
    wakeActive.value = false;
    return;
  }
  if (update.wakeTriggered) {
    wakeActive.value = false;
    listening.value = true;
    statusMessage.value = "已唤醒，请说话…";
  }
  if (update.partial && update.text) {
    interim.value = update.text;
    return;
  }
  if (update.text) {
    appendText(update.text);
    interim.value = "";
  }
  if (update.turnEnded) {
    listening.value = false;
    statusMessage.value = "";
    scheduleWakeResume();
  }
}

async function start() {
  if (props.disabled || listening.value) {
    return;
  }
  statusMessage.value = "";
  interim.value = "";
  if (!isTauri()) {
    statusMessage.value = "语音输入需要桌面应用；请先手动输入。";
    return;
  }
  try {
    const model = await getWhisperModelStatus();
    if (!model.installed) {
      statusMessage.value = "本地语音模型未安装；请先安装模型，或手动输入。";
      return;
    }
    if (wakeActive.value) {
      await stopWakeListening().catch(() => undefined);
      wakeActive.value = false;
    }
    if (!unlisten) {
      unlisten = await subscribeToVoiceUpdates(onVoiceUpdate);
    }
    await startVoiceCapture("whisper-tiny", "zh-CN");
    listening.value = true;
    statusMessage.value = "正在听，请说话…";
  } catch (error) {
    listening.value = false;
    statusMessage.value = `语音启动失败：${String(error)}；请检查麦克风权限，或手动输入。`;
  }
}

async function stop() {
  if (!listening.value) {
    return;
  }
  try {
    await stopVoiceCapture();
  } catch {
    // Best-effort stop; the UI still returns to typing.
  }
  listening.value = false;
  statusMessage.value = "";
  interim.value = "";
  scheduleWakeResume();
}

onMounted(() => {
  void armWake();
});

onUnmounted(() => {
  if (resumeTimer !== undefined) {
    clearTimeout(resumeTimer);
    resumeTimer = undefined;
  }
  if (listening.value) {
    void stopVoiceCapture().catch(() => undefined);
  }
  void stopWakeListening().catch(() => undefined);
  unlisten?.();
  unlisten = undefined;
});
</script>

<template>
  <div class="min-w-0">
    <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
      <label class="text-sm font-bold text-slate-800" :for="`voice-${label}`">
        {{ label }}
      </label>
      <button
        type="button"
        class="min-h-9 rounded-lg border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          listening
            ? 'border-rose-300 bg-rose-50 text-rose-800'
            : 'border-cyan-700 bg-white text-cyan-900 hover:bg-cyan-50'
        "
        data-testid="kiosk-voice-toggle"
        :disabled="disabled"
        @click="listening ? stop() : start()"
      >
        {{ listening ? "停止语音" : "语音输入" }}
      </button>
    </div>
    <textarea
      :id="`voice-${label}`"
      class="min-h-28 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-base leading-7 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:bg-slate-100"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      rows="4"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    ></textarea>
    <p
      v-if="interim"
      class="mb-0 mt-1 rounded-lg border border-dashed border-cyan-200 bg-cyan-50 px-2 py-1 text-xs text-cyan-900"
      data-testid="kiosk-voice-interim"
    >
      正在识别：{{ interim }}
    </p>
    <p
      v-if="statusMessage"
      class="mb-0 mt-1 text-xs leading-5 text-slate-600"
      role="status"
      aria-live="polite"
    >
      {{ statusMessage }}
    </p>
  </div>
</template>
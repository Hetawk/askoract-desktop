<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { isTauri } from "@tauri-apps/api/core";
import { useI18n } from "vue-i18n";
import { startVoiceCapture, stopVoiceCapture, subscribeToVoiceUpdates } from "../../services/voice";
import type { VoiceUpdate } from "../../types/voice";

/**
 * A text answer that can be typed or spoken. The microphone sits beside the
 * field it fills, shows when it is listening, and what it heard goes into
 * the field for the patient to check or correct.
 */
const props = defineProps<{
  modelValue: string;
  label: string;
  placeholder: string;
  language: "en" | "zh-CN";
}>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();
const { t } = useI18n();

const listening = ref(false);
const heard = ref("");
const problem = ref("");
const voiceAvailable = isTauri();
let unlisten: (() => void) | undefined;

function onUpdate(update: VoiceUpdate) {
  if (update.state === "error" || update.state === "unavailable" || update.state === "model_missing") {
    listening.value = false;
    heard.value = "";
    problem.value = t("kiosk.voice.failed");
    return;
  }
  if (update.text && update.partial) {
    heard.value = update.text;
  } else if (update.text) {
    heard.value = "";
    const current = props.modelValue.trim();
    emit("update:modelValue", current ? `${current} ${update.text.trim()}` : update.text.trim());
  }
  if (update.turnEnded || update.state === "idle") {
    listening.value = false;
    heard.value = "";
  }
}

async function toggle() {
  problem.value = "";
  if (listening.value) {
    listening.value = false;
    await stopVoiceCapture().catch(() => undefined);
    return;
  }
  try {
    unlisten ??= await subscribeToVoiceUpdates(onUpdate);
    await startVoiceCapture("whisper-tiny", props.language);
    listening.value = true;
  } catch {
    listening.value = false;
    problem.value = t("kiosk.voice.failed");
  }
}

const micLabel = computed(() =>
  listening.value ? t("kiosk.voice.stop") : t("kiosk.voice.start"),
);

onBeforeUnmount(() => {
  if (listening.value) void stopVoiceCapture().catch(() => undefined);
  unlisten?.();
});
</script>

<template>
  <div>
    <label class="block text-xl font-bold text-slate-900" for="kiosk-voice-field">{{ label }}</label>
    <div class="mt-3 flex flex-col gap-3 sm:flex-row sm:items-stretch">
      <textarea
        id="kiosk-voice-field"
        class="min-h-40 w-full flex-1 rounded-2xl border-2 border-slate-300 bg-white p-4 text-xl leading-8 text-slate-900 focus-visible:border-cyan-700 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
        :value="modelValue"
        :placeholder="placeholder"
        data-testid="kiosk-problem"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      />
      <button
        v-if="voiceAvailable"
        type="button"
        class="flex min-h-16 shrink-0 items-center justify-center gap-3 rounded-2xl border-2 px-6 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 sm:w-48 sm:flex-col"
        :class="listening ? 'border-rose-600 bg-rose-50 text-rose-800' : 'border-cyan-800 bg-white text-cyan-900 hover:bg-cyan-50'"
        :aria-pressed="listening"
        data-testid="kiosk-mic"
        @click="toggle"
      >
        <span class="relative flex h-10 w-10 items-center justify-center" aria-hidden="true">
          <span v-if="listening" class="absolute h-full w-full rounded-full bg-rose-400 opacity-50 motion-safe:animate-ping" />
          <svg class="relative h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        </span>
        {{ micLabel }}
      </button>
    </div>
    <p v-if="listening" class="mt-3 mb-0 rounded-xl bg-rose-50 px-4 py-3 text-lg text-rose-900" role="status" data-testid="kiosk-listening">
      {{ heard ? t("kiosk.voice.heard", { text: heard }) : t("kiosk.voice.listening") }}
    </p>
    <p v-else-if="problem" class="mt-3 mb-0 rounded-xl bg-slate-100 px-4 py-3 text-lg text-slate-800" role="status">
      {{ problem }}
    </p>
    <p v-else class="mt-3 mb-0 text-lg text-slate-600">
      {{ voiceAvailable ? t("kiosk.voice.hint") : t("kiosk.voice.typeOnly") }}
    </p>
  </div>
</template>

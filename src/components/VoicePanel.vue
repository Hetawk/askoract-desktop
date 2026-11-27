<script setup lang="ts">
import type { VoiceSessionState } from "../types/voice";

withDefaults(
  defineProps<{
    state: VoiceSessionState;
    errorMessage: string;
    assistantSpeaking?: boolean;
    modelProgress?: number | null;
    modelInstalled?: boolean;
    modelInstallFailed?: boolean;
  }>(),
  {
    assistantSpeaking: false,
    modelProgress: null,
    modelInstalled: false,
    modelInstallFailed: false,
  },
);

defineEmits<{
  install: [];
  start: [];
  stop: [];
}>();

const waveformBars = Array.from({ length: 36 }, (_, index) => index);
</script>

<template>
  <section
    class="shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    aria-labelledby="voice-title"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Voice interface
        </p>
        <h2 id="voice-title" class="text-base font-bold tracking-tight text-slate-900">
          Push-to-talk
        </h2>
      </div>
      <span class="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[0.68rem] font-bold text-cyan-900">
        Whisper.cpp · local
      </span>
    </div>

    <div
      class="voice-wave flex min-h-[3.75rem] items-center justify-center gap-1 overflow-hidden rounded-lg border border-cyan-100 bg-cyan-50/50 px-3"
      :class="{ 'voice-wave-active': state === 'listening' || assistantSpeaking }"
      role="img"
      :aria-label="
        state === 'listening'
          ? 'Microphone is active; local voice visualization'
          : assistantSpeaking
            ? 'Assistant is speaking; voice visualization'
            : 'Voice visualization idle'
      "
    >
      <span
        v-for="bar in waveformBars"
        :key="bar"
        class="voice-wave-bar h-2 w-1 rounded-full bg-cyan-800/70"
        :style="{ '--bar-index': bar }"
        aria-hidden="true"
      ></span>
    </div>

    <div
      v-if="state === 'installing_model'"
      class="mt-3"
      aria-live="polite"
      aria-atomic="true"
    >
      <div class="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <span class="font-semibold text-slate-700">Downloading verified Whisper model</span>
        <strong class="tabular-nums text-cyan-900">{{ modelProgress ?? 0 }}%</strong>
      </div>
      <div
        class="h-2.5 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label="Whisper model download progress"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="modelProgress ?? 0"
      >
        <div
          class="h-full rounded-full bg-cyan-800 transition-[width] duration-200"
          :style="{ width: `${modelProgress ?? 0}%` }"
        ></div>
      </div>
      <p class="mb-0 mt-1.5 text-xs leading-5 text-slate-500">
        The model is checked before it becomes available. Do not close the app until it finishes.
      </p>
    </div>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p class="m-0 text-sm font-bold text-slate-800" role="status" aria-live="polite">
        {{
          assistantSpeaking
            ? "Assistant speaking"
            : state === "checking_model"
              ? "Checking local speech model…"
              : state === "model_missing"
                ? "Local speech model needs setup"
                : state === "installing_model"
                  ? `Downloading Whisper model · ${modelProgress ?? 0}%`
                  : state === "requesting"
                    ? "Requesting microphone access…"
                    : state === "listening"
                      ? "Listening — select Stop when finished"
                      : state === "transcribing"
                        ? "Transcribing locally…"
                        : state === "error"
                          ? "Voice session unavailable"
                          : modelInstalled
                            ? "Speech model installed · microphone off"
                          : "Microphone off"
        }}
      </p>
      <p class="m-0 text-xs text-slate-500">
        Mic starts only on request · audio not saved or sent
      </p>
    </div>

    <p v-if="errorMessage" class="mb-0 mt-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>

    <button
      v-if="state === 'model_missing' || modelInstallFailed"
      class="mt-3 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      @click="$emit('install')"
    >
      {{ modelInstallFailed ? "Retry local model download" : "Download local model (~74 MiB)" }}
    </button>
    <button
      v-else-if="state === 'installing_model' || state === 'checking_model'"
      class="mt-3 min-h-11 w-full cursor-wait rounded-lg bg-slate-300 px-4 py-2.5 text-sm font-bold text-slate-600"
      type="button"
      disabled
    >
      {{ state === "installing_model" ? "Installing model…" : "Checking…" }}
    </button>
    <button
      v-else-if="state === 'idle' || state === 'error' || state === 'unavailable'"
      class="mt-3 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      @click="$emit('start')"
    >
      Start push-to-talk
    </button>
    <button
      v-else
      class="mt-3 min-h-11 w-full rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
      type="button"
      @click="$emit('stop')"
    >
      Stop microphone
    </button>
  </section>
</template>

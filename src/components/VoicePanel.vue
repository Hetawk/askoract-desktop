<script setup lang="ts">
import { TURN_PHASE_LABELS, type TurnPhase } from "../types/interaction";
import type { VoiceSessionState } from "../types/voice";

withDefaults(
  defineProps<{
    state: VoiceSessionState;
    turnPhase?: TurnPhase;
    errorMessage: string;
    assistantSpeaking?: boolean;
    modelProgress?: number | null;
    modelInstalled?: boolean;
    modelInstallFailed?: boolean;
  }>(),
  {
    turnPhase: "ready",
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

const phaseOrder: TurnPhase[] = ["ready", "listening", "processing", "review", "feedback_ready"];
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
          Push-to-talk turn
        </h2>
      </div>
      <span class="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[0.68rem] font-bold text-cyan-900">
        Whisper.cpp · local
      </span>
    </div>

    <ol
      class="mb-3 grid grid-cols-5 gap-1"
      aria-label="Conversation turn phases"
    >
      <li
        v-for="phase in phaseOrder"
        :key="phase"
        class="rounded-md border px-1 py-1.5 text-center text-[0.6rem] font-semibold leading-tight"
        :class="
          turnPhase === phase ||
          (phase === 'feedback_ready' && turnPhase === 'awaiting_feedback') ||
          (phase === 'processing' && turnPhase === 'awaiting_feedback')
            ? 'border-cyan-800 bg-cyan-900 text-white'
            : 'border-slate-200 bg-slate-50 text-slate-500'
        "
      >
        {{
          phase === "feedback_ready"
            ? "Feedback"
            : phase === "processing"
              ? "Process"
              : TURN_PHASE_LABELS[phase].replace(" transcript", "")
        }}
      </li>
    </ol>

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
                      ? "Listening — select Stop listening to end your turn"
                      : state === "transcribing"
                        ? "Processing last audio · preparing review…"
                        : state === "error"
                          ? "Voice session unavailable"
                          : turnPhase === "review"
                            ? "Microphone off · review transcript before feedback"
                            : turnPhase === "awaiting_feedback"
                              ? "Microphone off · feedback in progress"
                              : turnPhase === "feedback_ready"
                                ? "Microphone off · feedback ready for this turn"
                            : modelInstalled
                              ? "Speech model installed · ready for a turn"
                            : "Microphone off · ready"
        }}
      </p>
      <p class="m-0 text-xs text-slate-500">
        Esc stops listening · audio not saved or sent
      </p>
    </div>

    <p v-if="errorMessage" class="mb-0 mt-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>

    <div
      v-if="turnPhase === 'unavailable' || state === 'error' || state === 'unavailable'"
      class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5"
      role="status"
      aria-live="polite"
    >
      <p class="mb-1 text-xs font-bold text-amber-950">Voice unavailable for a new turn</p>
      <p class="mb-0 text-xs leading-5 text-amber-900">
        {{
          state === "model_missing"
            ? "Download the verified Whisper model to enable local push-to-talk. Browser-only preview can still use the camera panel."
            : state === "unavailable"
              ? "Local voice capture is not available in this runtime. Open the Tauri desktop app after the model is installed."
              : "Fix the issue below, then try Start listening again. Any reviewed transcript draft is kept if listening did not start."
        }}
      </p>
    </div>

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
      v-else-if="state === 'listening' || state === 'requesting' || state === 'transcribing'"
      class="mt-3 min-h-11 w-full rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-wait disabled:opacity-70"
      type="button"
      :disabled="state === 'transcribing'"
      @click="$emit('stop')"
    >
      {{ state === "transcribing" ? "Ending turn…" : "Stop listening · end turn" }}
    </button>
    <button
      v-else
      class="mt-3 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      @click="$emit('start')"
    >
      Start listening
    </button>
  </section>
</template>

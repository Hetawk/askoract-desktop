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
    wakePhrase?: string;
    wakeArmed?: boolean;
    wakeSupported?: boolean;
    inputLocked?: boolean;
  }>(),
  {
    turnPhase: "ready",
    assistantSpeaking: false,
    modelProgress: null,
    modelInstalled: false,
    modelInstallFailed: false,
    wakePhrase: "Hey AskOrAct",
    wakeArmed: false,
    wakeSupported: false,
    inputLocked: false,
  },
);

defineEmits<{
  install: [];
  start: [];
  stop: [];
}>();

const waveformBars = Array.from({ length: 28 }, (_, index) => index);

const phaseOrder: TurnPhase[] = [
  "ready",
  "listening",
  "processing",
  "awaiting_feedback",
  "feedback_ready",
];
</script>

<template>
  <section
    class="shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    aria-labelledby="voice-title"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Voice
        </p>
        <h2 id="voice-title" class="text-base font-bold tracking-tight text-slate-900">
          Wake phrase
        </h2>
      </div>
      <span class="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-1 text-[0.68rem] font-bold text-cyan-900">
        {{ wakeSupported ? "Wake · Web Speech" : "Talk fallback" }}
      </span>
    </div>

    <ol class="mb-3 grid grid-cols-5 gap-1" aria-label="Conversation turn phases">
      <li
        v-for="phase in phaseOrder"
        :key="phase"
        class="rounded-md border px-1 py-1.5 text-center text-[0.6rem] font-semibold leading-tight"
        :class="
          turnPhase === phase ||
          (phase === 'processing' && turnPhase === 'review') ||
          (phase === 'awaiting_feedback' && turnPhase === 'review')
            ? 'border-cyan-800 bg-cyan-900 text-white'
            : 'border-slate-200 bg-slate-50 text-slate-500'
        "
      >
        {{
          phase === "awaiting_feedback"
            ? "Thinking"
            : phase === "feedback_ready"
              ? "Reply"
              : phase === "processing"
                ? "Process"
                : TURN_PHASE_LABELS[phase]
        }}
      </li>
    </ol>

    <div
      class="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-center"
      role="status"
      aria-live="polite"
    >
      <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.1em] text-slate-500">
        Say
      </p>
      <p class="mb-0 mt-0.5 text-base font-extrabold tracking-tight text-slate-900">
        “{{ wakePhrase }}”
      </p>
      <p class="mb-0 mt-1 text-xs text-slate-600">
        {{
          wakeArmed
            ? "Listening for wake phrase…"
            : wakeSupported
              ? "Wake listening paused while busy"
              : "Wake speech unavailable here — use Talk"
        }}
      </p>
    </div>

    <div
      class="voice-wave flex min-h-[3rem] items-center justify-center gap-1 overflow-hidden rounded-lg border border-cyan-100 bg-cyan-50/50 px-3"
      :class="{ 'voice-wave-active': state === 'listening' || assistantSpeaking || wakeArmed }"
      role="img"
      :aria-label="
        state === 'listening'
          ? 'Microphone is active'
          : assistantSpeaking
            ? 'Assistant is speaking'
            : wakeArmed
              ? 'Listening for wake phrase'
              : 'Voice idle'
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
        <span class="font-semibold text-slate-700">Downloading Whisper model</span>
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
    </div>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p class="m-0 text-sm font-bold text-slate-800" role="status" aria-live="polite">
        {{
          assistantSpeaking
            ? "Speaking response…"
            : state === "checking_model"
              ? "Checking speech model…"
              : state === "model_missing"
                ? "Speech model needs setup"
                : state === "installing_model"
                  ? `Downloading model · ${modelProgress ?? 0}%`
                  : state === "requesting"
                    ? "Requesting microphone…"
                    : state === "listening"
                      ? "Listening — pause or End turn when finished"
                      : state === "transcribing"
                        ? "Processing speech…"
                        : state === "error"
                          ? "Voice unavailable"
                          : turnPhase === "awaiting_feedback"
                            ? "Thinking…"
                            : turnPhase === "feedback_ready"
                              ? "Response ready"
                              : inputLocked
                                ? "Input locked while busy"
                                : modelInstalled || wakeSupported
                                  ? "Ready"
                                  : "Ready · Talk fallback"
        }}
      </p>
      <p class="m-0 text-xs text-slate-500">Esc ends turn</p>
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
      <p class="mb-1 text-xs font-bold text-amber-950">Voice unavailable</p>
      <p class="mb-0 text-xs leading-5 text-amber-900">
        {{
          state === "model_missing"
            ? "Download the local Whisper model for desktop capture. Wake phrase still works where Web Speech is available."
            : state === "unavailable"
              ? "Local Whisper capture needs the Tauri desktop app. Use wake phrase or Talk where Web Speech is available."
              : "Fix the issue below, then try again. Your draft is kept if capture did not start."
        }}
      </p>
    </div>

    <button
      v-if="state === 'model_missing' || modelInstallFailed"
      class="mt-3 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      @click="$emit('install')"
    >
      {{ modelInstallFailed ? "Retry model download" : "Download speech model (~74 MiB)" }}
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
      {{ state === "transcribing" ? "Ending turn…" : "End turn" }}
    </button>
    <button
      v-else
      class="mt-3 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
      type="button"
      :disabled="inputLocked"
      @click="$emit('start')"
    >
      Talk
    </button>
    <p class="mb-0 mt-2 text-[0.68rem] leading-4 text-slate-500">
      Prefer the wake phrase. Talk is the accessible fallback. Audio stays on this device until a response is requested.
    </p>
  </section>
</template>

<script setup lang="ts">
import type { AgentUiStatus } from "../types/agentStatus";
import type { VoiceSessionState } from "../types/voice";

withDefaults(
  defineProps<{
    state: VoiceSessionState;
    agentStatus: AgentUiStatus;
    agentStatusLabel: string;
    errorMessage: string;
    assistantSpeaking?: boolean;
    modelProgress?: number | null;
    modelInstalled?: boolean;
    modelInstallFailed?: boolean;
    wakePhrase?: string;
    wakeSupported?: boolean;
    inputLocked?: boolean;
  }>(),
  {
    assistantSpeaking: false,
    modelProgress: null,
    modelInstalled: false,
    modelInstallFailed: false,
    wakePhrase: "Hey AskOrAct",
    wakeSupported: false,
    inputLocked: false,
  },
);

defineEmits<{
  install: [];
  start: [];
  stop: [];
}>();

const waveformBars = Array.from({ length: 20 }, (_, index) => index);
</script>

<template>
  <section
    class="shrink-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
    aria-labelledby="voice-title"
  >
    <div class="mb-2 flex items-center justify-between gap-2">
      <h2 id="voice-title" class="m-0 text-sm font-bold tracking-tight text-slate-900">
        Voice
      </h2>
      <span
        class="rounded-md border px-2 py-0.5 text-[0.68rem] font-semibold"
        :class="
          agentStatus === 'listening'
            ? 'border-rose-200 bg-rose-50 text-rose-800'
            : agentStatus === 'thinking'
              ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
              : agentStatus === 'responding'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : agentStatus === 'unavailable'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
        "
        role="status"
        aria-live="polite"
        data-testid="agent-status"
      >
        {{ agentStatusLabel }}
      </span>
    </div>

    <div
      class="voice-wave mb-2 flex min-h-[2.25rem] items-center justify-center gap-0.5 overflow-hidden rounded-lg border border-slate-100 bg-slate-50 px-2"
      :class="{
        'voice-wave-active':
          agentStatus === 'listening' || agentStatus === 'responding',
      }"
      role="img"
      :aria-label="agentStatusLabel"
    >
      <span
        v-for="bar in waveformBars"
        :key="bar"
        class="voice-wave-bar h-1.5 w-0.5 rounded-full bg-cyan-800/60"
        :style="{ '--bar-index': bar }"
        aria-hidden="true"
      ></span>
    </div>

    <div
      v-if="state === 'installing_model'"
      class="mb-2"
      aria-live="polite"
      aria-atomic="true"
    >
      <div class="mb-1 flex items-center justify-between gap-2 text-xs">
        <span class="font-semibold text-slate-700">Downloading Whisper model</span>
        <strong class="tabular-nums text-cyan-900">{{ modelProgress ?? 0 }}%</strong>
      </div>
      <div
        class="h-2 overflow-hidden rounded-full bg-slate-200"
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

    <p v-if="errorMessage" class="mb-2 rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>

    <div
      v-if="agentStatus === 'unavailable' || state === 'error' || state === 'unavailable' || state === 'model_missing'"
      class="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2"
      role="status"
      aria-live="polite"
    >
      <p class="mb-0.5 text-xs font-bold text-amber-950">Voice unavailable</p>
      <p class="mb-0 text-[0.7rem] leading-4 text-amber-900">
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
      class="min-h-10 w-full rounded-lg bg-cyan-900 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      @click="$emit('install')"
    >
      {{ modelInstallFailed ? "Retry model download" : "Download speech model (~74 MiB)" }}
    </button>
    <button
      v-else-if="state === 'installing_model' || state === 'checking_model'"
      class="min-h-10 w-full cursor-wait rounded-lg bg-slate-300 px-3 py-2 text-sm font-bold text-slate-600"
      type="button"
      disabled
    >
      {{ state === "installing_model" ? "Installing model…" : "Checking…" }}
    </button>
    <button
      v-else-if="state === 'listening' || state === 'requesting' || state === 'transcribing'"
      class="min-h-10 w-full rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-wait disabled:opacity-70"
      type="button"
      :disabled="state === 'transcribing'"
      @click="$emit('stop')"
    >
      {{ state === "transcribing" ? "Ending turn…" : "End turn" }}
    </button>
    <button
      v-else
      class="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
      type="button"
      :disabled="inputLocked"
      @click="$emit('start')"
    >
      Talk
    </button>
    <p class="mb-0 mt-1.5 text-[0.65rem] leading-4 text-slate-500">
      {{
        wakeSupported
          ? `Prefer “${wakePhrase}”. Talk is the accessible fallback.`
          : "Wake speech unavailable here — use Talk."
      }}
      Esc ends turn.
    </p>
  </section>
</template>

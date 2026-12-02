<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { AgentUiStatus } from "../types/agentStatus";
import type { VoiceSessionState } from "../types/voice";
import type { WhisperModelPhase } from "../services/whisperModel";

const props = withDefaults(
  defineProps<{
    state: VoiceSessionState;
    agentStatus: AgentUiStatus;
    agentStatusLabel: string;
    errorMessage: string;
    assistantSpeaking?: boolean;
    modelProgress?: number | null;
    modelInstalled?: boolean;
    modelDownloaded?: boolean;
    modelPhase?: WhisperModelPhase | null;
    modelInstallFailed?: boolean;
    browserCaptureLimited?: boolean;
    wakePhrase?: string;
    wakeSupported?: boolean;
    inputLocked?: boolean;
  }>(),
  {
    assistantSpeaking: false,
    modelProgress: null,
    modelInstalled: false,
    modelDownloaded: false,
    modelPhase: null,
    modelInstallFailed: false,
    browserCaptureLimited: false,
    wakePhrase: "Hey AskOrAct",
    wakeSupported: false,
    inputLocked: false,
  },
);

defineEmits<{
  install: [];
  download: [];
  cancelDownload: [];
  start: [];
  stop: [];
}>();

const { t } = useI18n();
const waveformBars = Array.from({ length: 20 }, (_, index) => index);

const modelBusy = computed(
  () =>
    props.state === "installing_model" ||
    props.state === "checking_model" ||
    props.modelPhase === "downloading" ||
    props.modelPhase === "installing",
);

const needsModelAction = computed(
  () =>
    !props.modelInstalled &&
    (props.state === "model_missing" ||
      props.state === "unavailable" ||
      props.state === "error" ||
      props.modelInstallFailed ||
      props.modelPhase === "missing" ||
      props.modelPhase === "downloaded" ||
      props.modelPhase === "error" ||
      props.modelPhase === "downloading" ||
      props.modelPhase === "installing"),
);

const modelStatusLabel = computed(() => {
  if (props.modelInstalled || props.modelPhase === "installed") {
    return t("voice.modelStatusInstalled");
  }
  if (props.modelPhase === "downloading" || props.state === "installing_model") {
    return t("voice.modelStatusDownloading");
  }
  if (props.modelPhase === "installing") {
    return t("voice.modelStatusInstalling");
  }
  if (props.modelDownloaded || props.modelPhase === "downloaded") {
    return t("voice.modelStatusDownloaded");
  }
  if (props.modelPhase === "error" || props.modelInstallFailed) {
    return t("voice.modelStatusError");
  }
  return t("voice.modelStatusMissing");
});

const unavailableDetail = computed(() => {
  if (props.state === "model_missing" || (!props.modelInstalled && props.modelPhase === "missing")) {
    return t("voice.modelMissing");
  }
  if (props.browserCaptureLimited) {
    return t("voice.whisperNeedsTauri");
  }
  if (props.state === "unavailable") {
    return t("voice.whisperNeedsTauri");
  }
  return t("voice.fixAndRetry");
});
</script>

<template>
  <section
    class="min-w-0 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm short:p-2 sm:p-3.5 lg:p-4"
    aria-labelledby="voice-title"
    data-testid="voice-panel"
  >
    <div class="mb-1.5 flex min-w-0 items-center justify-between gap-2 short:mb-1 sm:mb-2">
      <h2 id="voice-title" class="m-0 min-w-0 truncate text-sm font-bold tracking-tight text-slate-900">
        {{ t("voice.title") }}
      </h2>
      <span
        class="max-w-[58%] shrink-0 truncate rounded-md border px-2 py-0.5 text-[0.68rem] font-semibold"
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
        :title="agentStatusLabel"
      >
        {{ agentStatusLabel }}
      </span>
    </div>

    <div
      class="voice-wave mb-1.5 flex min-h-[1.75rem] items-center justify-center gap-0.5 overflow-hidden rounded-lg border border-slate-100 bg-slate-50 px-2 short:mb-1 short:min-h-[1.35rem] sm:mb-2 sm:min-h-[2.25rem]"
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
      v-if="modelBusy && modelProgress !== null"
      class="mb-2"
      aria-live="polite"
      aria-atomic="true"
    >
      <div class="mb-1 flex items-center justify-between gap-2 text-xs">
        <span class="font-semibold text-slate-700">{{ t("voice.downloadingModel") }}</span>
        <strong class="tabular-nums text-cyan-900">{{ modelProgress ?? 0 }}%</strong>
      </div>
      <div
        class="h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        :aria-label="t('voice.downloadProgressAria')"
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
      v-if="agentStatus === 'unavailable' || state === 'error' || state === 'unavailable' || state === 'model_missing' || needsModelAction"
      class="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2"
      role="status"
      aria-live="polite"
      data-testid="voice-unavailable"
    >
      <p class="mb-0.5 text-xs font-bold text-amber-950">{{ t("voice.unavailableTitle") }}</p>
      <p class="mb-1 text-[0.7rem] leading-4 text-amber-900">
        {{ unavailableDetail }}
      </p>
      <p class="mb-0 text-[0.7rem] leading-4 text-amber-900" data-testid="model-status">
        {{ t("voice.modelStatusLabel") }}: {{ modelStatusLabel }}
      </p>
      <p
        v-if="browserCaptureLimited"
        class="mb-0 mt-1 text-[0.7rem] leading-4 text-amber-900"
        data-testid="browser-voice-note"
      >
        {{ t("voice.browserPrepareNote") }}
      </p>
    </div>

    <div v-if="needsModelAction || modelBusy" class="flex flex-col gap-1.5">
      <button
        class="min-h-10 w-full rounded-lg bg-cyan-900 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-wait disabled:bg-slate-300 disabled:text-slate-600"
        type="button"
        data-testid="install-model"
        :disabled="modelBusy"
        :aria-label="t('voice.installModelAria')"
        @click="$emit('install')"
      >
        {{
          modelBusy && modelPhase === "installing"
            ? t("voice.installing")
            : modelInstallFailed
              ? t("voice.retryInstall")
              : t("voice.installModel")
        }}
      </button>
      <button
        class="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-wait disabled:bg-slate-100 disabled:text-slate-500"
        type="button"
        data-testid="download-model"
        :disabled="modelBusy && modelPhase !== 'downloading'"
        :aria-label="t('voice.downloadModelAria')"
        @click="modelPhase === 'downloading' ? $emit('cancelDownload') : $emit('download')"
      >
        {{
          modelPhase === "downloading"
            ? t("voice.cancelDownload")
            : modelInstallFailed
              ? t("voice.retryDownload")
              : t("voice.downloadModel")
        }}
      </button>
      <button
        v-if="state === 'checking_model'"
        class="min-h-10 w-full cursor-wait rounded-lg bg-slate-300 px-3 py-2 text-sm font-bold text-slate-600"
        type="button"
        disabled
      >
        {{ t("voice.checking") }}
      </button>
    </div>
    <button
      v-else-if="state === 'listening' || state === 'requesting' || state === 'transcribing'"
      class="min-h-10 w-full rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-900 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-wait disabled:opacity-70"
      type="button"
      :disabled="state === 'transcribing'"
      data-testid="end-turn"
      @click="$emit('stop')"
    >
      {{ state === "transcribing" ? t("voice.endingTurn") : t("voice.endTurn") }}
    </button>
    <button
      v-else-if="browserCaptureLimited"
      class="min-h-10 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-bold text-slate-500"
      type="button"
      disabled
      data-testid="talk-needs-tauri"
      :aria-label="t('voice.talkNeedsTauri')"
    >
      {{ t("voice.talkNeedsTauri") }}
    </button>
    <button
      v-else
      class="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
      type="button"
      :disabled="inputLocked"
      data-testid="talk"
      @click="$emit('start')"
    >
      {{ t("voice.talk") }}
    </button>
    <p class="mb-0 mt-1.5 text-[0.65rem] leading-4 text-slate-500 short-xs:line-clamp-2">
      {{
        wakeSupported
          ? t("voice.wakePrefer", { phrase: wakePhrase })
          : t("voice.wakeUnavailable")
      }}
      {{ " " }}{{ t("voice.escEnds") }}
    </p>
  </section>
</template>

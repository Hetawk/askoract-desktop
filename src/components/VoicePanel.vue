<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { AgentUiStatus } from "../types/agentStatus";
import type { VoiceMode, VoiceSessionState, WakeEngineKind } from "../types/voice";
import type { WhisperModelPhase } from "../services/whisperModel";

export type HeardHint = {
  kind: "wake_miss" | "no_speech";
  text: string;
};

export type VoiceDiagnosticsView = {
  micPermission: PermissionState | "unsupported";
  cameraPermission: PermissionState | "unsupported";
  activeMic: string;
  activeCamera: string;
  wakeEngine: WakeEngineKind;
  wakeState: string;
  lastError: string;
};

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
    nativeApp?: boolean;
    micLevel?: number;
    speechActive?: boolean;
    wakeEngine?: WakeEngineKind;
    wakeState?: string;
    diagnostics?: VoiceDiagnosticsView | null;
    voiceMode?: VoiceMode;
    heardHint?: HeardHint | null;
    /** Post-reply window: next speech continues without the wake phrase. */
    followUpListening?: boolean;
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
    nativeApp: false,
    micLevel: 0,
    speechActive: false,
    wakeEngine: "unavailable",
    wakeState: "stopped",
    diagnostics: null,
    voiceMode: "wake",
    heardHint: null,
    followUpListening: false,
  },
);

const emit = defineEmits<{
  install: [];
  download: [];
  cancelDownload: [];
  start: [];
  stop: [];
  retryWake: [];
  openSettings: [target: "camera" | "microphone"];
  refreshDiagnostics: [];
  retryCamera: [];
  setMode: [mode: VoiceMode];
}>();

const { t } = useI18n();
const waveformBars = Array.from({ length: 20 }, (_, index) => index);
const BAR_WEIGHTS = [
  0.38, 0.52, 0.68, 0.82, 0.94, 1.0, 0.92, 0.78, 0.96, 1.0, 0.95, 0.84, 0.74,
  0.92, 1.0, 0.88, 0.72, 0.58, 0.45, 0.35,
];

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
  if (
    props.state === "model_missing" ||
    (!props.modelInstalled && props.modelPhase === "missing")
  ) {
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

const useLiveMeter = computed(
  () =>
    props.nativeApp &&
    props.agentStatus !== "responding" &&
    (props.micLevel > 0 ||
      props.wakeState === "listening" ||
      props.wakeState === "active_turn" ||
      props.agentStatus === "listening"),
);

function barStyle(index: number) {
  if (!useLiveMeter.value) {
    return { "--bar-index": index };
  }
  const normalized = Math.max(0, Math.min(100, props.micLevel)) / 100;
  const weight = BAR_WEIGHTS[index] ?? 0.6;
  const scale = 0.45 + normalized * weight * 2.7;
  return {
    "--bar-index": index,
    transform: `scaleY(${scale.toFixed(2)})`,
  };
}

const modeLocked = computed(
  () =>
    props.inputLocked ||
    props.state === "listening" ||
    props.state === "requesting" ||
    props.state === "transcribing",
);

const MODES: VoiceMode[] = ["wake", "direct"];

function selectMode(mode: VoiceMode) {
  if (!modeLocked.value && mode !== props.voiceMode) {
    emit("setMode", mode);
  }
}

function onModeKeydown(event: KeyboardEvent) {
  const step =
    event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
  if (step === 0) {
    return;
  }
  event.preventDefault();
  const next = MODES[(MODES.indexOf(props.voiceMode) + step + MODES.length) % MODES.length];
  selectMode(next);
  const group = (event.currentTarget as HTMLElement | null)?.parentElement;
  const target = group?.querySelector<HTMLElement>(`[data-mode="${next}"]`);
  target?.focus();
}

const phraseLabel = computed(() => props.wakePhrase.trim() || "Hey AskOrAct");

/** One clear line: is the app waiting for the wake phrase, or transcribing right now? */
const voiceStatusLine = computed<{ tone: "waiting" | "listening" | "processing"; text: string } | null>(
  () => {
    if (props.agentStatus === "unavailable" || needsModelAction.value || modelBusy.value) {
      return null;
    }
    if (props.state === "listening" || props.state === "requesting") {
      return {
        tone: "listening",
        text: props.followUpListening ? t("voice.stateFollowUp") : t("voice.stateListening"),
      };
    }
    if (props.state === "transcribing") {
      return { tone: "processing", text: t("voice.stateProcessing") };
    }
    if (props.state !== "idle" || props.agentStatus !== "ready" || props.wakeState === "paused") {
      return null;
    }
    return {
      tone: "waiting",
      text:
        props.voiceMode === "direct"
          ? t("voice.stateDirectReady")
          : t("voice.stateWaiting", { phrase: phraseLabel.value }),
    };
  },
);

const heardHintText = computed(() => {
  const hint = props.heardHint;
  if (!hint) {
    return "";
  }
  if (hint.kind === "wake_miss") {
    return t("voice.heardHint", { text: hint.text, phrase: phraseLabel.value });
  }
  return props.voiceMode === "direct"
    ? t("voice.noSpeechDirect")
    : t("voice.noSpeechWake", { phrase: phraseLabel.value });
});

const talkLabel = computed(() => {
  if (props.state === "transcribing") {
    return t("voice.endingTurn");
  }
  return props.voiceMode === "direct" ? t("voice.stop") : t("voice.endTurn");
});

const wakeHintText = computed(() => {
  if (props.voiceMode === "direct" && props.agentStatus !== "unavailable") {
    return t("voice.wakeDirectActive");
  }
  if (props.nativeApp) {
    if (props.wakeState === "unavailable" || props.agentStatus === "unavailable") {
      return t("voice.wakeMicUnavailable");
    }
    if (props.wakeState === "paused") {
      return t("voice.wakeLocalPaused");
    }
    return t("voice.wakeLocalActive", { phrase: props.wakePhrase });
  }
  return props.wakeSupported
    ? t("voice.wakePrefer", { phrase: props.wakePhrase })
    : t("voice.wakeUnavailable");
});

const showMicRecovery = computed(
  () =>
    props.nativeApp &&
    props.modelInstalled &&
    (props.wakeState === "unavailable" ||
      props.state === "error" ||
      props.state === "unavailable"),
);

function formatPermission(value: PermissionState | "unsupported" | undefined) {
  switch (value) {
    case "granted":
      return t("voice.troubleshooting.permGranted");
    case "denied":
      return t("voice.troubleshooting.permDenied");
    case "prompt":
      return t("voice.troubleshooting.permPrompt");
    default:
      return t("voice.troubleshooting.permUnknown");
  }
}

const wakeEngineLabel = computed(() => {
  if (props.wakeEngine === "local-whisper") {
    return t("voice.troubleshooting.engineLocalWhisper", {
      state: props.wakeState || "listening",
    });
  }
  if (props.wakeEngine === "web-speech") {
    return t("voice.troubleshooting.engineWebSpeech");
  }
  return t("voice.troubleshooting.engineUnavailable");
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
        <span
          v-if="agentStatus === 'listening'"
          class="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-rose-600 motion-safe:animate-pulse"
          aria-hidden="true"
        ></span>
        {{ agentStatusLabel }}
      </span>
    </div>

    <div
      class="mb-1.5 grid grid-cols-2 gap-0.5 rounded-full border border-slate-200 bg-slate-100 p-0.5 short:mb-1"
      role="radiogroup"
      :aria-label="t('voice.modeAria')"
      data-testid="voice-mode-toggle"
    >
      <button
        v-for="mode in MODES"
        :key="mode"
        type="button"
        role="radio"
        class="min-h-8 min-w-0 truncate rounded-full px-2 text-[0.72rem] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          voiceMode === mode
            ? 'bg-cyan-900 text-white shadow-sm'
            : 'text-slate-600 hover:bg-white hover:text-slate-900'
        "
        :aria-checked="voiceMode === mode"
        :tabindex="voiceMode === mode ? 0 : -1"
        :disabled="modeLocked"
        :data-mode="mode"
        :data-testid="`voice-mode-${mode}`"
        :title="
          mode === 'wake' ? t('voice.modeWakeHint', { phrase: phraseLabel }) : t('voice.modeDirectHint')
        "
        @click="selectMode(mode)"
        @keydown="onModeKeydown"
      >
        {{ mode === "wake" ? t("voice.modeWake") : t("voice.modeDirect") }}
      </button>
    </div>

    <div
      class="voice-wave mb-1.5 flex min-h-[1.75rem] items-center justify-center gap-0.5 overflow-hidden rounded-lg border border-slate-100 bg-slate-50 px-2 short:mb-1 short:min-h-[1.35rem] sm:mb-2 sm:min-h-[2.25rem]"
      :class="{
        'voice-wave-active':
          !useLiveMeter &&
          (agentStatus === 'listening' || agentStatus === 'responding'),
      }"
      role="meter"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="micLevel"
      :aria-label="t('voice.micLevelAria', { level: micLevel })"
      data-testid="mic-level-meter"
    >
      <span
        v-for="bar in waveformBars"
        :key="bar"
        class="voice-wave-bar h-1.5 w-0.5 rounded-full transition-transform duration-75"
        :class="
          speechActive || agentStatus === 'listening'
            ? 'bg-rose-600/80'
            : micLevel > 4
              ? 'bg-cyan-700'
              : 'bg-cyan-800/45'
        "
        :style="barStyle(bar)"
        aria-hidden="true"
      ></span>
    </div>

    <div class="mb-1.5 min-h-5 short:mb-1" data-testid="voice-feedback-line">
      <p
        v-if="voiceStatusLine"
        class="m-0 flex min-w-0 items-center gap-1.5 text-[0.72rem] font-semibold leading-5"
        :class="
          voiceStatusLine.tone === 'listening'
            ? 'text-rose-700'
            : voiceStatusLine.tone === 'processing'
              ? 'text-cyan-800'
              : 'text-slate-600'
        "
        role="status"
        aria-live="polite"
        data-testid="voice-state-line"
      >
        <span
          class="h-1.5 w-1.5 shrink-0 rounded-full"
          :class="
            voiceStatusLine.tone === 'listening'
              ? 'bg-rose-600 motion-safe:animate-pulse'
              : voiceStatusLine.tone === 'processing'
                ? 'bg-cyan-700 motion-safe:animate-pulse'
                : 'bg-emerald-600'
          "
          aria-hidden="true"
        ></span>
        <span class="min-w-0 truncate">{{ voiceStatusLine.text }}</span>
      </p>
      <Transition
        enter-active-class="transition-opacity duration-200"
        leave-active-class="transition-opacity duration-700"
        enter-from-class="opacity-0"
        leave-to-class="opacity-0"
      >
        <p
          v-if="heardHint && heardHintText"
          class="m-0 mt-0.5 line-clamp-2 break-words text-[0.68rem] leading-4 text-slate-500"
          role="status"
          aria-live="polite"
          data-testid="heard-hint"
        >
          {{ heardHintText }}
        </p>
      </Transition>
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
      <div v-if="showMicRecovery" class="mt-1.5 flex flex-wrap gap-1.5">
        <button
          class="min-h-7 rounded border border-amber-400 bg-white px-2 text-[0.68rem] font-bold text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          type="button"
          data-testid="retry-wake"
          @click="emit('retryWake')"
        >
          {{ t("voice.retryWake") }}
        </button>
        <button
          class="min-h-7 rounded border border-amber-400 bg-white px-2 text-[0.68rem] font-bold text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          type="button"
          data-testid="open-mic-settings"
          @click="emit('openSettings', 'microphone')"
        >
          {{ t("voice.openMicSettings") }}
        </button>
      </div>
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
      {{ talkLabel }}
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
      {{ wakeHintText }}{{ " " }}{{ t("voice.escEnds") }}
    </p>

    <details
      class="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[0.68rem]"
      data-testid="troubleshooting-section"
    >
      <summary
        class="cursor-pointer select-none font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="troubleshooting-toggle"
        @click="emit('refreshDiagnostics')"
      >
        {{ t("voice.troubleshooting.title") }}
      </summary>
      <div class="mt-2 space-y-1 text-[0.68rem] leading-4 text-slate-700" data-testid="troubleshooting-panel">
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.micPermission") }}</span>
          <strong class="truncate text-right text-slate-800">
            {{ formatPermission(diagnostics?.micPermission) }}
          </strong>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.cameraPermission") }}</span>
          <strong class="truncate text-right text-slate-800">
            {{ formatPermission(diagnostics?.cameraPermission) }}
          </strong>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.activeMic") }}</span>
          <strong class="max-w-[58%] truncate text-right text-slate-800" :title="diagnostics?.activeMic || ''">
            {{ diagnostics?.activeMic || t("voice.troubleshooting.noneDetected") }}
          </strong>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.activeCamera") }}</span>
          <strong class="max-w-[58%] truncate text-right text-slate-800" :title="diagnostics?.activeCamera || ''">
            {{ diagnostics?.activeCamera || t("voice.troubleshooting.noneDetected") }}
          </strong>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.modelStatus") }}</span>
          <strong class="max-w-[58%] truncate text-right text-slate-800">{{ modelStatusLabel }}</strong>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-slate-500">{{ t("voice.troubleshooting.wakeEngine") }}</span>
          <strong class="max-w-[58%] truncate text-right text-slate-800">{{ wakeEngineLabel }}</strong>
        </div>
        <div v-if="diagnostics?.lastError" class="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[0.65rem] text-rose-900">
          <span class="font-semibold">{{ t("voice.troubleshooting.lastError") }}:</span>
          <span class="ml-1 break-all">{{ diagnostics.lastError }}</span>
        </div>
        <div class="flex flex-wrap gap-1 pt-1">
          <button
            class="min-h-6 rounded border border-slate-300 bg-white px-2 text-[0.65rem] font-semibold text-slate-700 hover:bg-slate-100"
            type="button"
            data-testid="diag-refresh"
            @click="emit('refreshDiagnostics')"
          >
            {{ t("voice.troubleshooting.refresh") }}
          </button>
          <button
            class="min-h-6 rounded border border-slate-300 bg-white px-2 text-[0.65rem] font-semibold text-slate-700 hover:bg-slate-100"
            type="button"
            data-testid="diag-retry-camera"
            @click="emit('retryCamera')"
          >
            {{ t("voice.troubleshooting.retryCamera") }}
          </button>
          <button
            v-if="nativeApp"
            class="min-h-6 rounded border border-slate-300 bg-white px-2 text-[0.65rem] font-semibold text-slate-700 hover:bg-slate-100"
            type="button"
            data-testid="diag-camera-settings"
            @click="emit('openSettings', 'camera')"
          >
            {{ t("voice.troubleshooting.openCameraSettings") }}
          </button>
          <button
            v-if="nativeApp"
            class="min-h-6 rounded border border-slate-300 bg-white px-2 text-[0.65rem] font-semibold text-slate-700 hover:bg-slate-100"
            type="button"
            data-testid="diag-mic-settings"
            @click="emit('openSettings', 'microphone')"
          >
            {{ t("voice.troubleshooting.openMicSettings") }}
          </button>
        </div>
      </div>
    </details>
  </section>
</template>

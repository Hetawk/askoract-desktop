<script setup lang="ts">
import { isTauri } from "@tauri-apps/api/core";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { DownloadEvent, Update } from "@tauri-apps/plugin-updater";
import CameraPanel from "./components/CameraPanel.vue";
import ReviewPanels from "./components/ReviewPanels.vue";
import QwenFeedbackPanel from "./components/QwenFeedbackPanel.vue";
import TopBar from "./components/TopBar.vue";
import TranscriptPanel from "./components/TranscriptPanel.vue";
import UpdateNotice from "./components/UpdateNotice.vue";
import VoicePanel from "./components/VoicePanel.vue";
import WorkflowSidebar from "./components/WorkflowSidebar.vue";
import { resolveWakePhrase } from "./config/wake";
import { agentStatusLabel, modelFailureMessage, validationReasonMessage } from "./i18n";
import { parseModelFailure, WhisperModelError } from "./services/modelErrors";
import {
  installLocalWhisperModel,
  startVoiceCapture,
  stopVoiceCapture,
  subscribeToVoiceUpdates,
} from "./services/voice";
import {
  cancelWhisperModelDownload,
  downloadWhisperModel,
  getWhisperModelStatus,
  isBrowserVoiceCaptureLimited,
  type WhisperModelPhase,
  type WhisperModelStatus,
} from "./services/whisperModel";
import { checkDemoApi, requestDemoFeedback } from "./services/feedback";
import { validateTranscriptDraft } from "./services/transcriptValidation";
import { checkForDesktopUpdate, installDesktopUpdate } from "./services/updates";
import {
  isWakeSpeechAvailable,
  WakePhraseListener,
} from "./services/wakePhrase";
import type { CameraQualityCue } from "./types/camera";
import { resolveAgentUiStatus } from "./types/agentStatus";
import type { TurnPhase } from "./types/interaction";
import type { TranscriptEntry, VoiceSessionState, VoiceUpdate } from "./types/voice";

/** End the turn after this much silence following the last transcript chunk. */
const SILENCE_END_MS = 2_800;

const { t, locale } = useI18n();
const wakePhrase = resolveWakePhrase();
const wakeSupported = isWakeSpeechAvailable();

const state = ref<VoiceSessionState>("idle");
const errorMessage = ref("");
const transcript = ref<TranscriptEntry[]>([]);
const draftText = ref("");
const validationMessage = ref("");
const transcriptText = computed(() =>
  transcript.value.map((entry) => entry.text).join("\n").trim(),
);
const feedback = ref("");
const feedbackModel = ref("");
const feedbackTranscript = ref("");
const feedbackLoading = ref(false);
const feedbackError = ref("");
const apiStatus = ref<"checking" | "connected" | "disconnected">("checking");
const assistantSpeaking = ref(false);
const activePanel = ref<"feedback" | "review" | "workflow">("feedback");
const modelDownloadProgress = ref<number | null>(null);
const modelInstalled = ref(false);
const modelDownloaded = ref(false);
const modelPhase = ref<WhisperModelPhase | null>(null);
const modelInstallFailed = ref(false);
const browserCaptureLimited = isBrowserVoiceCaptureLimited();
let modelPollTimer: number | undefined;
const turnComplete = ref(false);
const cameraQualityCue = ref<CameraQualityCue | null>(null);
const updateStatus = ref<"hidden" | "available" | "downloading" | "error">("hidden");
const updateVersion = ref("");
const updateProgress = ref<number | null>(null);
const updateErrorMessage = ref("");
const wakeArmed = ref(false);
const wakeError = ref("");
let unlisten: (() => void) | undefined;
let updateCheckTimer: number | undefined;
let availableUpdate: Update | null = null;
let dismissedUpdateVersion = "";
let checkingForUpdate = false;
let nextEntryId = 0;
let apiCheckRequestId = 0;
let silenceTimer: number | undefined;
let wakeListener: WakePhraseListener | null = null;
let feedbackRequestId = 0;
let autoFeedbackPending = false;

const feedbackMatchesTranscript = computed(
  () => feedbackTranscript.value === draftText.value.trim(),
);

const micBusy = computed(
  () =>
    state.value === "listening" ||
    state.value === "requesting" ||
    state.value === "transcribing",
);

const inputLocked = computed(
  () =>
    micBusy.value ||
    feedbackLoading.value ||
    assistantSpeaking.value ||
    state.value === "checking_model" ||
    state.value === "installing_model",
);

const turnPhase = computed<TurnPhase>(() => {
  if (
    state.value === "error" ||
    state.value === "unavailable" ||
    state.value === "model_missing"
  ) {
    return "unavailable";
  }
  if (
    state.value === "checking_model" ||
    state.value === "installing_model" ||
    state.value === "requesting" ||
    state.value === "transcribing"
  ) {
    return "processing";
  }
  if (state.value === "listening") {
    return "listening";
  }
  if (feedbackLoading.value) {
    return "awaiting_feedback";
  }
  if (feedback.value && feedbackMatchesTranscript.value) {
    return "feedback_ready";
  }
  if (turnComplete.value || draftText.value.trim()) {
    return "review";
  }
  return "ready";
});

/** Stable chrome status — never mirrors Web Speech restart flaps. */
const agentStatus = computed(() =>
  resolveAgentUiStatus({
    voiceState: state.value,
    feedbackLoading: feedbackLoading.value,
    assistantSpeaking: assistantSpeaking.value,
  }),
);

const agentStatusLabelText = computed(() =>
  agentStatusLabel(t, agentStatus.value, wakePhrase),
);

const feedbackBlockedReason = computed(() => {
  if (micBusy.value) {
    return t("feedback.blockedSpeaking");
  }
  if (feedbackLoading.value) {
    return t("feedback.blockedInProgress");
  }
  if (assistantSpeaking.value) {
    return t("feedback.blockedWaitSpeak");
  }
  if (!draftText.value.trim()) {
    return t("feedback.blockedEmpty");
  }
  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    return validationReasonMessage(t, validation.code);
  }
  return "";
});

async function applyWindowTitle() {
  const title = t("app.windowTitle");
  if (typeof document !== "undefined") {
    document.title = title;
    document.documentElement.lang = locale.value === "zh-CN" ? "zh-CN" : "en";
  }
  if (!isTauri()) {
    return;
  }
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setTitle(title);
  } catch {
    // Browser preview / missing window API — document.title is enough.
  }
}

watch(locale, () => {
  void applyWindowTitle();
});

watch(draftText, () => {
  validationMessage.value = "";
  if (!feedbackLoading.value) {
    feedbackError.value = "";
  }
});

watch(inputLocked, (locked) => {
  if (locked) {
    disarmWake();
  } else {
    armWakeIfReady();
  }
});

function clearSilenceTimer() {
  if (silenceTimer !== undefined) {
    window.clearTimeout(silenceTimer);
    silenceTimer = undefined;
  }
}

function scheduleSilenceEnd() {
  clearSilenceTimer();
  if (state.value !== "listening") {
    return;
  }
  silenceTimer = window.setTimeout(() => {
    if (state.value === "listening") {
      void stopListening();
    }
  }, SILENCE_END_MS);
}

function syncDraftFromTranscript() {
  draftText.value = transcriptText.value;
}

function handleVoiceUpdate(update: VoiceUpdate) {
  state.value = update.state;
  if (update.progress !== undefined && update.state === "installing_model") {
    modelDownloadProgress.value = update.progress;
  }
  if (update.text?.trim()) {
    if (inputLocked.value && !micBusy.value && state.value !== "transcribing") {
      // Ignore stray segments while thinking/speaking.
      return;
    }
    stopSpeaking();
    if (!feedbackLoading.value) {
      feedbackError.value = "";
    }
    transcript.value.push({
      id: `segment-${++nextEntryId}`,
      text: update.text.trim(),
    });
    if (!turnComplete.value || state.value === "listening" || state.value === "transcribing") {
      draftText.value = transcriptText.value;
    }
    // Natural end-of-turn: after the last heard chunk, silence ends the turn.
    if (state.value === "listening") {
      scheduleSilenceEnd();
    }
  }
  if (update.state === "idle" && turnComplete.value) {
    syncDraftFromTranscript();
    activePanel.value = "feedback";
    if (autoFeedbackPending) {
      autoFeedbackPending = false;
      void requestFeedback({ auto: true });
    }
  }
  if (update.state === "idle" && !turnComplete.value && !inputLocked.value) {
    armWakeIfReady();
  }
  if (update.state === "error") {
    turnComplete.value = false;
    autoFeedbackPending = false;
    clearSilenceTimer();
    errorMessage.value =
      update.errorCode === "microphone_permission_denied"
        ? t("errors.micDenied")
        : update.errorCode === "model_missing"
          ? t("errors.modelMissing")
          : update.errorCode === "transcription_overloaded"
            ? t("errors.transcriptionOverloaded")
            : t("errors.voiceStopped");
    armWakeIfReady();
  }
}

function disarmWake() {
  wakeListener?.stop();
  wakeArmed.value = false;
}

function armWakeIfReady() {
  if (inputLocked.value || !wakeSupported) {
    disarmWake();
    return;
  }
  if (
    state.value === "model_missing" ||
    state.value === "checking_model" ||
    state.value === "installing_model"
  ) {
    // Wake can still work without Whisper when Web Speech is available,
    // but desktop Whisper path is preferred once the model is ready.
  }
  if (!wakeListener) {
    wakeListener = new WakePhraseListener({
      phrase: wakePhrase,
      onWake: () => {
        wakeArmed.value = false;
        void startListening({ fromWake: true });
      },
      onError: (message) => {
        wakeError.value = message;
      },
      onStatus: (listening) => {
        wakeArmed.value = listening;
      },
    });
  }
  wakeError.value = "";
  wakeListener.start();
}

async function refreshApiStatus() {
  const requestId = ++apiCheckRequestId;
  apiStatus.value = "checking";
  const connected = await checkDemoApi();
  if (requestId === apiCheckRequestId) {
    apiStatus.value = connected ? "connected" : "disconnected";
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && state.value === "listening") {
    event.preventDefault();
    void stopListening();
  }
}

async function checkForAppUpdate() {
  if (!isTauri() || checkingForUpdate || availableUpdate) {
    return;
  }
  checkingForUpdate = true;
  try {
    const update = await checkForDesktopUpdate();
    if (!update) {
      updateStatus.value = "hidden";
      updateErrorMessage.value = "";
      return;
    }
    if (update.version === dismissedUpdateVersion) {
      await update.close();
      return;
    }
    availableUpdate = update;
    updateVersion.value = update.version;
    updateErrorMessage.value = "";
    updateStatus.value = "available";
  } catch {
    updateErrorMessage.value = t("errors.updateCheckFailed");
    updateStatus.value = "error";
  } finally {
    checkingForUpdate = false;
  }
}

async function installAvailableUpdate() {
  if (!availableUpdate) {
    await checkForAppUpdate();
    return;
  }
  updateStatus.value = "downloading";
  updateProgress.value = null;
  updateErrorMessage.value = "";
  let downloadedBytes = 0;
  let contentLength: number | undefined;
  const onProgress = (event: DownloadEvent) => {
    if (event.event === "Started") {
      contentLength = event.data.contentLength;
      downloadedBytes = 0;
      updateProgress.value = contentLength ? 0 : null;
    } else if (event.event === "Progress") {
      downloadedBytes += event.data.chunkLength;
      updateProgress.value = contentLength
        ? Math.min(100, Math.floor((downloadedBytes / contentLength) * 100))
        : null;
    } else {
      updateProgress.value = 100;
    }
  };
  try {
    await installDesktopUpdate(availableUpdate, onProgress);
  } catch {
    updateErrorMessage.value = t("errors.updateInstallFailed");
    updateStatus.value = "error";
  }
}

async function dismissAvailableUpdate() {
  if (availableUpdate) {
    dismissedUpdateVersion = availableUpdate.version;
    try {
      await availableUpdate.close();
      availableUpdate = null;
    } catch {
      updateErrorMessage.value = t("errors.updateDismissFailed");
      updateStatus.value = "error";
      return;
    }
  }
  updateStatus.value = "hidden";
}

function retryUpdate() {
  if (availableUpdate) {
    updateErrorMessage.value = "";
    updateStatus.value = "available";
    return;
  }
  void checkForAppUpdate();
}

async function refreshModelStatus(opts: { syncVoiceState?: boolean } = {}) {
  const status = await getWhisperModelStatus();
  modelInstalled.value = status.installed;
  modelDownloaded.value = status.downloaded;
  modelPhase.value = status.phase;
  if (status.progress !== null && status.progress !== undefined) {
    modelDownloadProgress.value = status.progress;
  }
  if (status.phase === "error") {
    modelInstallFailed.value = true;
    if (!errorMessage.value) {
      errorMessage.value = modelFailureMessage(t, activeModelJob ?? "download", {
        code: status.error,
        detail: status.errorDetail,
      });
    }
  } else if (status.installed || status.downloaded) {
    // A successful retry must leave the Error state.
    modelInstallFailed.value = false;
  }
  if (opts.syncVoiceState) {
    if (status.installed) {
      if (
        state.value === "model_missing" ||
        state.value === "checking_model" ||
        state.value === "installing_model"
      ) {
        state.value = browserCaptureLimited ? "unavailable" : "idle";
        if (browserCaptureLimited) {
          errorMessage.value = t("errors.modelReadyBrowserLimited");
        }
      }
    } else if (
      state.value === "idle" ||
      state.value === "checking_model" ||
      state.value === "installing_model"
    ) {
      state.value = "model_missing";
    }
  }
  return status;
}

/** Which model action the user started; the poll finishes "download" jobs itself. */
let activeModelJob: "install" | "download" | null = null;

/** Settle UI state after a model install/download, showing the real reason on failure. */
function finishModelJob(kind: "install" | "download", status: WhisperModelStatus) {
  stopModelPoll();
  activeModelJob = null;
  modelInstalled.value = status.installed;
  modelDownloaded.value = status.downloaded;
  const succeeded =
    status.phase !== "error" && (kind === "install" ? status.installed : status.installed || status.downloaded);
  if (succeeded) {
    modelDownloadProgress.value = 100;
    modelPhase.value = status.installed ? "installed" : "downloaded";
    modelInstallFailed.value = false;
    state.value = status.installed ? (browserCaptureLimited ? "unavailable" : "idle") : "model_missing";
    errorMessage.value =
      status.installed && browserCaptureLimited ? t("errors.modelReadyBrowserLimited") : "";
  } else {
    modelPhase.value = "error";
    modelInstallFailed.value = true;
    state.value = "model_missing";
    errorMessage.value = modelFailureMessage(t, kind, {
      code: status.error,
      detail: status.errorDetail,
    });
  }
  armWakeIfReady();
}

function modelFailureStatus(err: unknown): WhisperModelStatus {
  // Tauri rejects with "code[:detail]"; a plain fetch failure means the local preview API is down.
  const failure =
    err instanceof WhisperModelError
      ? { code: err.code, detail: err.detail }
      : isTauri()
        ? parseModelFailure(err)
        : { code: "model_api_http", detail: undefined };
  return {
    phase: "error",
    progress: null,
    installed: false,
    downloaded: false,
    installedPath: "",
    stagingPath: "",
    error: failure.code,
    errorDetail: failure.detail,
  };
}

function stopModelPoll() {
  if (modelPollTimer !== undefined) {
    window.clearInterval(modelPollTimer);
    modelPollTimer = undefined;
  }
}

function startModelPoll() {
  stopModelPoll();
  modelPollTimer = window.setInterval(() => {
    void (async () => {
      const status = await refreshModelStatus({ syncVoiceState: true });
      if (status.phase !== "downloading" && status.phase !== "installing") {
        if (activeModelJob === "download") {
          // Browser download is fire-and-forget; the poll reports success or the real error.
          finishModelJob("download", status);
          return;
        }
        stopModelPoll();
        if (status.phase !== "error" && state.value === "installing_model") {
          state.value = status.installed
            ? browserCaptureLimited
              ? "unavailable"
              : "idle"
            : "model_missing";
        }
        armWakeIfReady();
      }
    })();
  }, 400);
}

onMounted(async () => {
  window.addEventListener("keydown", onKeydown);
  void applyWindowTitle();
  void refreshApiStatus();
  if (isTauri()) {
    void checkForAppUpdate();
    updateCheckTimer = window.setInterval(() => {
      void checkForAppUpdate();
    }, 24 * 60 * 60 * 1000);
  }
  try {
    unlisten = await subscribeToVoiceUpdates(handleVoiceUpdate);
    state.value = "checking_model";
    const status = await refreshModelStatus();
    if (status.installed) {
      state.value = browserCaptureLimited ? "unavailable" : "idle";
      if (browserCaptureLimited) {
        errorMessage.value = t("errors.modelReadyBrowserLimited");
      }
    } else {
      state.value = "model_missing";
    }
  } catch {
    state.value = "error";
    errorMessage.value = t("errors.voiceService");
  }
  armWakeIfReady();
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  clearSilenceTimer();
  stopModelPoll();
  disarmWake();
  wakeListener = null;
  if (updateCheckTimer !== undefined) {
    window.clearInterval(updateCheckTimer);
  }
  unlisten?.();
  stopSpeaking();
});

async function startListening(opts: { fromWake?: boolean } = {}) {
  if (inputLocked.value && state.value !== "idle" && state.value !== "error") {
    return;
  }
  if (feedbackLoading.value || assistantSpeaking.value) {
    return;
  }
  stopSpeaking();
  disarmWake();
  clearSilenceTimer();
  const previousTurnComplete = turnComplete.value;
  validationMessage.value = "";
  feedbackError.value = "";
  wakeError.value = "";
  state.value = "requesting";
  errorMessage.value = "";
  try {
    await startVoiceCapture();
    turnComplete.value = false;
    autoFeedbackPending = false;
  } catch {
    turnComplete.value = previousTurnComplete;
    errorMessage.value = opts.fromWake
      ? t("errors.wakeNeedsWhisper")
      : t("errors.voiceNeedsDesktop");
    state.value = modelInstalled.value ? "error" : "model_missing";
    armWakeIfReady();
  }
}

async function installModel() {
  activeModelJob = "install";
  state.value = "installing_model";
  modelPhase.value = "installing";
  modelDownloadProgress.value = modelDownloaded.value ? 100 : 0;
  modelInstallFailed.value = false;
  errorMessage.value = "";
  disarmWake();
  try {
    if (!modelDownloaded.value && !modelInstalled.value) {
      modelPhase.value = "downloading";
      startModelPoll();
      await downloadWhisperModel();
    }
    const status = await installLocalWhisperModel();
    finishModelJob("install", status);
  } catch (err) {
    finishModelJob("install", modelFailureStatus(err));
  }
}

async function downloadModel() {
  activeModelJob = "download";
  state.value = "installing_model";
  modelPhase.value = "downloading";
  modelDownloadProgress.value = 0;
  modelInstallFailed.value = false;
  errorMessage.value = "";
  disarmWake();
  startModelPoll();
  try {
    await downloadWhisperModel();
    const status = await refreshModelStatus();
    if (status.phase === "downloading") {
      // Browser preview downloads in the background; the poll finishes the job.
      return;
    }
    finishModelJob("download", status);
  } catch (err) {
    finishModelJob("download", modelFailureStatus(err));
  }
}
async function cancelModelDownload() {
  activeModelJob = null;
  await cancelWhisperModelDownload();
  stopModelPoll();
  await refreshModelStatus();
  state.value = "model_missing";
  modelPhase.value = modelDownloaded.value ? "downloaded" : "missing";
  armWakeIfReady();
}

async function stopListening() {
  clearSilenceTimer();
  turnComplete.value = true;
  autoFeedbackPending = true;
  state.value = "transcribing";
  try {
    await stopVoiceCapture();
  } catch {
    turnComplete.value = false;
    autoFeedbackPending = false;
    state.value = "error";
    errorMessage.value = t("errors.stopFailed");
    armWakeIfReady();
  }
}

function clearTranscript() {
  if (inputLocked.value) {
    return;
  }
  stopSpeaking();
  transcript.value = [];
  draftText.value = "";
  turnComplete.value = false;
  autoFeedbackPending = false;
  validationMessage.value = "";
  feedback.value = "";
  feedbackModel.value = "";
  feedbackTranscript.value = "";
  feedbackError.value = "";
  armWakeIfReady();
}

async function requestFeedback(opts: { auto?: boolean } = {}) {
  if (feedbackLoading.value || micBusy.value || assistantSpeaking.value) {
    return;
  }

  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    const reason = validationReasonMessage(t, validation.code);
    validationMessage.value = reason;
    feedbackError.value = reason;
    if (!opts.auto) {
      activePanel.value = "feedback";
    }
    armWakeIfReady();
    return;
  }

  const text = validation.normalized;
  draftText.value = text;
  const requestId = ++feedbackRequestId;
  feedbackLoading.value = true;
  feedbackTranscript.value = text;
  feedback.value = "";
  feedbackModel.value = "";
  feedbackError.value = "";
  validationMessage.value = "";
  activePanel.value = "feedback";
  disarmWake();
  try {
    const result = await requestDemoFeedback(text);
    if (requestId !== feedbackRequestId) {
      return;
    }
    feedback.value = result.feedback;
    feedbackModel.value = result.model;
  } catch (error) {
    if (requestId !== feedbackRequestId) {
      return;
    }
    feedbackError.value =
      error instanceof Error ? error.message : t("errors.feedbackFailed");
    void refreshApiStatus();
  } finally {
    if (requestId === feedbackRequestId) {
      feedbackLoading.value = false;
      armWakeIfReady();
    }
  }
}

function speakFeedback(text: string) {
  if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale.value === "zh-CN" ? "zh-CN" : "en-US";
    utterance.onstart = () => {
      assistantSpeaking.value = true;
      disarmWake();
    };
    utterance.onend = () => {
      assistantSpeaking.value = false;
      armWakeIfReady();
    };
    utterance.onerror = () => {
      assistantSpeaking.value = false;
      feedbackError.value = t("errors.speakFailed");
      armWakeIfReady();
    };
    window.speechSynthesis.speak(utterance);
    return;
  }
  feedbackError.value = t("errors.speakUnavailable");
}

function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  assistantSpeaking.value = false;
}
</script>

<template>
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-900">
    <TopBar :api-status="apiStatus" />

    <main
      class="mx-auto flex min-h-0 w-full min-w-0 max-w-[92rem] flex-1 flex-col gap-1.5 overflow-hidden px-3 py-1.5 sm:gap-2.5 sm:px-5 sm:py-2.5 lg:gap-3 lg:px-8 lg:py-3 short:gap-1 short:py-1"
      data-testid="app-main"
    >
      <UpdateNotice
        v-if="updateStatus !== 'hidden'"
        :status="updateStatus"
        :version="updateVersion"
        :progress="updateProgress"
        :error-message="updateErrorMessage"
        @check="retryUpdate"
        @dismiss="dismissAvailableUpdate"
        @install="installAvailableUpdate"
      />

      <!--
        Wide (≥1024): transcript | right rail side-by-side.
        Narrow: stack with transcript as primary row; rail capped + scrolls.
      -->
      <div
        class="grid min-h-0 min-w-0 flex-1 gap-2 sm:gap-3 max-lg:grid-rows-[minmax(0,1fr)_minmax(10.5rem,min(38vh,22rem))] lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] lg:grid-rows-none xl:grid-cols-[minmax(0,1.95fr)_minmax(16rem,22rem)]"
        data-testid="app-layout"
      >
        <TranscriptPanel
          class="min-h-0 min-w-0 overflow-hidden"
          :entries="transcript"
          :state="state"
          :agent-status="agentStatus"
          :agent-status-label="agentStatusLabelText"
          :draft-text="draftText"
          :validation-message="validationMessage"
          :feedback="feedback"
          :feedback-model="feedbackModel"
          :feedback-loading="feedbackLoading"
          :feedback-matches-transcript="feedbackMatchesTranscript"
          :assistant-speaking="assistantSpeaking"
          :input-locked="inputLocked"
          :wake-phrase="wakePhrase"
          @update:draft-text="draftText = $event"
          @clear-transcript="clearTranscript"
          @speak="speakFeedback"
          @stop-speaking="stopSpeaking"
        >
          <template #camera>
            <CameraPanel
              variant="circle"
              :auto-start="true"
              @quality-cue="cameraQualityCue = $event"
            />
          </template>
        </TranscriptPanel>

        <aside
          class="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain sm:gap-3 lg:overflow-hidden short:gap-1.5"
          :aria-label="t('app.controlsAria')"
          data-testid="right-rail"
        >
          <div class="shrink-0">
            <VoicePanel
              :state="state"
              :agent-status="agentStatus"
              :agent-status-label="agentStatusLabelText"
              :error-message="errorMessage || wakeError"
              :assistant-speaking="assistantSpeaking"
              :model-progress="modelDownloadProgress"
              :model-installed="modelInstalled"
              :model-downloaded="modelDownloaded"
              :model-phase="modelPhase"
              :model-install-failed="modelInstallFailed"
              :browser-capture-limited="browserCaptureLimited"
              :wake-phrase="wakePhrase"
              :wake-supported="wakeSupported"
              :input-locked="inputLocked"
              @install="installModel"
              @download="downloadModel"
              @cancel-download="cancelModelDownload"
              @start="startListening()"
              @stop="stopListening"
            />
          </div>

          <nav
            class="flex shrink-0 gap-1 rounded-xl border border-slate-200 bg-white p-1"
            role="tablist"
            :aria-label="t('app.toolsAria')"
          >
            <button
              id="feedback-tab"
              class="min-h-9 min-w-0 flex-1 truncate rounded-lg px-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 sm:px-2"
              :class="activePanel === 'feedback' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'feedback'"
              aria-controls="feedback-panel"
              @click="activePanel = 'feedback'"
            >
              {{ t("app.tabFeedback") }}
            </button>
            <button
              id="review-tab"
              class="min-h-9 min-w-0 flex-1 truncate rounded-lg px-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 sm:px-2"
              :class="activePanel === 'review' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'review'"
              aria-controls="review-panel"
              @click="activePanel = 'review'"
            >
              {{ t("app.tabReview") }}
            </button>
            <button
              id="workflow-tab"
              class="min-h-9 min-w-0 flex-1 truncate rounded-lg px-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 sm:px-2"
              :class="activePanel === 'workflow' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'workflow'"
              aria-controls="workflow-panel"
              @click="activePanel = 'workflow'"
            >
              {{ t("app.tabWorkflow") }}
            </button>
          </nav>

          <div
            v-if="activePanel === 'feedback'"
            id="feedback-panel"
            class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
            role="tabpanel"
            aria-labelledby="feedback-tab"
          >
            <QwenFeedbackPanel
              :transcript="draftText"
              :loading="feedbackLoading"
              :error-message="feedbackError"
              :api-status="apiStatus"
              :turn-phase="turnPhase"
              :blocked-reason="feedbackBlockedReason"
              @request="requestFeedback()"
              @check-connection="refreshApiStatus"
            />
          </div>
          <div
            v-else-if="activePanel === 'review'"
            id="review-panel"
            class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
            role="tabpanel"
            aria-labelledby="review-tab"
          >
            <ReviewPanels :camera-quality-cue="cameraQualityCue" />
          </div>
          <div
            v-else
            id="workflow-panel"
            class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
            role="tabpanel"
            aria-labelledby="workflow-tab"
          >
            <WorkflowSidebar />
          </div>
        </aside>
      </div>

      <footer
        class="shrink-0 truncate border-t border-slate-200 pt-1 text-[0.65rem] leading-4 text-slate-600 short:pt-0.5 sm:pt-1.5 sm:text-[0.7rem]"
        data-testid="recommend-only-footer"
      >
        {{ t("app.footer") }}
      </footer>
    </main>
  </div>
</template>

<script setup lang="ts">
import { isTauri } from "@tauri-apps/api/core";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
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
import {
  hasLocalWhisperModel,
  installLocalWhisperModel,
  startVoiceCapture,
  stopVoiceCapture,
  subscribeToVoiceUpdates,
} from "./services/voice";
import { checkDemoApi, requestDemoFeedback } from "./services/feedback";
import { validateTranscriptDraft } from "./services/transcriptValidation";
import { checkForDesktopUpdate, installDesktopUpdate } from "./services/updates";
import {
  isWakeSpeechAvailable,
  WakePhraseListener,
} from "./services/wakePhrase";
import type { CameraQualityCue } from "./types/camera";
import type { TurnPhase } from "./types/interaction";
import type { TranscriptEntry, VoiceSessionState, VoiceUpdate } from "./types/voice";

/** End the turn after this much silence following the last transcript chunk. */
const SILENCE_END_MS = 2_800;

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
const modelInstallFailed = ref(false);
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

const feedbackBlockedReason = computed(() => {
  if (micBusy.value) {
    return "Finish speaking and end the turn before a response can start.";
  }
  if (feedbackLoading.value) {
    return "A response is already in progress.";
  }
  if (assistantSpeaking.value) {
    return "Wait until speaking finishes, or stop speaking first.";
  }
  if (!draftText.value.trim()) {
    return "Speak a turn (or type a short draft) before a response can start.";
  }
  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    return validation.reason;
  }
  return "";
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
        ? "Microphone permission was denied. Allow AskOrAct Desktop in System Settings."
        : update.errorCode === "model_missing"
          ? "The verified local Whisper model is not installed."
          : update.errorCode === "transcription_overloaded"
            ? "Listening stopped because audio queued faster than local transcription could process."
            : "Voice capture stopped. Check microphone permission and local model setup.";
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
    updateErrorMessage.value = "Check your internet connection, then retry the update check.";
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
    updateErrorMessage.value = "The update could not be installed. Retry the install or check again later.";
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
      updateErrorMessage.value = "The update notice could not be dismissed. Please restart the app.";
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

onMounted(async () => {
  window.addEventListener("keydown", onKeydown);
  void refreshApiStatus();
  if (isTauri()) {
    void checkForAppUpdate();
    updateCheckTimer = window.setInterval(() => {
      void checkForAppUpdate();
    }, 24 * 60 * 60 * 1000);
  }
  try {
    unlisten = await subscribeToVoiceUpdates(handleVoiceUpdate);
    if (unlisten) {
      state.value = "checking_model";
      modelInstalled.value = await hasLocalWhisperModel();
      state.value = modelInstalled.value ? "idle" : "model_missing";
    } else if (!isTauri()) {
      // Browser preview: no Whisper; wake + typed draft still work.
      state.value = "idle";
    }
  } catch {
    state.value = "error";
    errorMessage.value = "Could not connect to the local voice service.";
  }
  armWakeIfReady();
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  clearSilenceTimer();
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
    state.value = "error";
    turnComplete.value = previousTurnComplete;
    errorMessage.value = opts.fromWake
      ? "Wake phrase heard, but local Whisper capture needs the desktop app with the speech model installed. You can type a draft and retry the response."
      : "Local voice is available in the desktop app after the Whisper model is installed and microphone access is allowed.";
    armWakeIfReady();
  }
}

async function installModel() {
  state.value = "installing_model";
  modelDownloadProgress.value = 0;
  modelInstallFailed.value = false;
  errorMessage.value = "";
  disarmWake();
  try {
    await installLocalWhisperModel();
    modelDownloadProgress.value = 100;
    modelInstalled.value = true;
    state.value = "idle";
    armWakeIfReady();
  } catch {
    state.value = "error";
    modelInstallFailed.value = true;
    errorMessage.value =
      "The local model could not be installed. Check your network connection and available disk space.";
  }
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
    errorMessage.value = "The local voice session could not be stopped cleanly.";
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
    validationMessage.value = validation.reason;
    feedbackError.value = validation.reason;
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
      error instanceof Error ? error.message : "AskOrAct feedback could not be generated.";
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
    utterance.lang = navigator.language || "en-US";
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
      feedbackError.value = "The system voice could not play this feedback.";
      armWakeIfReady();
    };
    window.speechSynthesis.speak(utterance);
    return;
  }
  feedbackError.value = "System voice playback is unavailable in this app runtime.";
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

    <main class="mx-auto flex min-h-0 w-full max-w-[92rem] flex-1 flex-col gap-5 overflow-hidden px-5 py-5 sm:px-8 lg:px-10">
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

      <div class="flex shrink-0 items-end justify-between gap-4">
        <div class="max-w-2xl">
          <h1 class="mb-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
            AskOrAct
          </h1>
          <p class="mb-0 text-sm leading-6 text-slate-600">
            Say “{{ wakePhrase }}”, speak, then pause — AskOrAct asks, recommends, abstains, or escalates. It does not execute clinical actions.
          </p>
        </div>
        <div class="hidden shrink-0 text-right sm:block">
          <span class="block text-[0.65rem] uppercase tracking-[0.1em] text-slate-500">Session</span>
          <strong class="text-sm text-slate-800">Workstation</strong>
        </div>
      </div>

      <div class="grid min-h-0 flex-1 gap-5 md:grid-cols-[minmax(0,1.85fr)_minmax(17.5rem,0.75fr)]">
        <TranscriptPanel
          :entries="transcript"
          :state="state"
          :turn-phase="turnPhase"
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

        <aside class="flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden" aria-label="Conversation controls and tools">
          <div class="flex min-h-0 shrink-0 flex-col gap-3 overflow-y-auto max-h-[48%]">
            <VoicePanel
              :state="state"
              :turn-phase="turnPhase"
              :error-message="errorMessage || wakeError"
              :assistant-speaking="assistantSpeaking"
              :model-progress="modelDownloadProgress"
              :model-installed="modelInstalled"
              :model-install-failed="modelInstallFailed"
              :wake-phrase="wakePhrase"
              :wake-armed="wakeArmed"
              :wake-supported="wakeSupported"
              :input-locked="inputLocked"
              @install="installModel"
              @start="startListening()"
              @stop="stopListening"
            />
          </div>

          <nav
            class="flex shrink-0 gap-1 rounded-xl border border-slate-200 bg-white p-1"
            role="tablist"
            aria-label="Conversation tools"
          >
            <button
              id="feedback-tab"
              class="min-h-10 flex-1 rounded-lg px-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              :class="activePanel === 'feedback' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'feedback'"
              aria-controls="feedback-panel"
              @click="activePanel = 'feedback'"
            >
              Response
            </button>
            <button
              id="review-tab"
              class="min-h-10 flex-1 rounded-lg px-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              :class="activePanel === 'review' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'review'"
              aria-controls="review-panel"
              @click="activePanel = 'review'"
            >
              Review
            </button>
            <button
              id="workflow-tab"
              class="min-h-10 flex-1 rounded-lg px-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              :class="activePanel === 'workflow' ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-100'"
              type="button"
              role="tab"
              :aria-selected="activePanel === 'workflow'"
              aria-controls="workflow-panel"
              @click="activePanel = 'workflow'"
            >
              Workflow
            </button>
          </nav>

          <div
            v-if="activePanel === 'feedback'"
            id="feedback-panel"
            class="min-h-0 flex-1 overflow-y-auto"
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
            class="min-h-0 flex-1 overflow-y-auto"
            role="tabpanel"
            aria-labelledby="review-tab"
          >
            <ReviewPanels :camera-quality-cue="cameraQualityCue" />
          </div>
          <div
            v-else
            id="workflow-panel"
            class="min-h-0 flex-1 overflow-y-auto"
            role="tabpanel"
            aria-labelledby="workflow-tab"
          >
            <WorkflowSidebar />
          </div>
        </aside>
      </div>

      <footer class="shrink-0 border-t border-slate-200 pt-3 text-[0.72rem] leading-5 text-slate-600">
        Research / recommend-only · AskOrAct does not diagnose, prescribe, write charts, or actuate robots · Audio and camera frames stay on this device unless you request a response.
      </footer>
    </main>
  </div>
</template>

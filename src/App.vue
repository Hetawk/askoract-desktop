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
import type { CameraQualityCue } from "./types/camera";
import type { TurnPhase } from "./types/interaction";
import type { TranscriptEntry, VoiceSessionState, VoiceUpdate } from "./types/voice";

const state = ref<VoiceSessionState>("idle");
const errorMessage = ref("");
const transcript = ref<TranscriptEntry[]>([]);
const draftText = ref("");
const draftConfirmed = ref(false);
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
let unlisten: (() => void) | undefined;
let updateCheckTimer: number | undefined;
let availableUpdate: Update | null = null;
let dismissedUpdateVersion = "";
let checkingForUpdate = false;
let nextEntryId = 0;
let apiCheckRequestId = 0;

const feedbackMatchesTranscript = computed(
  () => feedbackTranscript.value === draftText.value.trim(),
);

const micBusy = computed(
  () =>
    state.value === "listening" ||
    state.value === "requesting" ||
    state.value === "transcribing",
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
    return "Stop listening to end your turn, then review the transcript before requesting feedback.";
  }
  if (feedbackLoading.value) {
    return "Feedback is already in progress for the submitted transcript.";
  }
  if (!draftText.value.trim()) {
    return "Speak a turn or type a synthetic demo transcript before requesting feedback.";
  }
  if (!draftConfirmed.value) {
    return "Confirm you have reviewed and edited the transcript draft.";
  }
  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    return validation.reason;
  }
  return "";
});

watch(draftText, () => {
  draftConfirmed.value = false;
  validationMessage.value = "";
  if (!feedbackLoading.value) {
    feedbackError.value = "";
  }
});

function syncDraftFromTranscript() {
  draftText.value = transcriptText.value;
  draftConfirmed.value = false;
}

function handleVoiceUpdate(update: VoiceUpdate) {
  state.value = update.state;
  if (update.progress !== undefined && update.state === "installing_model") {
    modelDownloadProgress.value = update.progress;
  }
  if (update.text?.trim()) {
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
      draftConfirmed.value = false;
    }
  }
  if (update.state === "idle" && turnComplete.value) {
    syncDraftFromTranscript();
    activePanel.value = "feedback";
  }
  if (update.state === "error") {
    turnComplete.value = false;
    errorMessage.value =
      update.errorCode === "microphone_permission_denied"
        ? "Microphone permission was denied. Allow AskOrAct Desktop in System Settings."
        : update.errorCode === "model_missing"
          ? "The verified local Whisper model is not installed."
          : update.errorCode === "transcription_overloaded"
            ? "Listening stopped because audio queued faster than local transcription could process."
            : "Voice capture stopped. Check microphone permission and local model setup.";
  }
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
    }
  } catch {
    state.value = "error";
    errorMessage.value = "Could not connect to the local voice service.";
  }
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  if (updateCheckTimer !== undefined) {
    window.clearInterval(updateCheckTimer);
  }
  unlisten?.();
  stopSpeaking();
});

async function startListening() {
  stopSpeaking();
  const previousTurnComplete = turnComplete.value;
  const previousConfirmed = draftConfirmed.value;
  validationMessage.value = "";
  feedbackError.value = "";
  state.value = "requesting";
  errorMessage.value = "";
  try {
    await startVoiceCapture();
    // Only clear draft confirmation after listening actually starts.
    turnComplete.value = false;
    draftConfirmed.value = false;
  } catch {
    state.value = "error";
    turnComplete.value = previousTurnComplete;
    draftConfirmed.value = previousConfirmed;
    errorMessage.value =
      "Local voice is available in the desktop app after the Whisper model is installed and microphone access is allowed.";
  }
}

async function installModel() {
  state.value = "installing_model";
  modelDownloadProgress.value = 0;
  modelInstallFailed.value = false;
  errorMessage.value = "";
  try {
    await installLocalWhisperModel();
    modelDownloadProgress.value = 100;
    modelInstalled.value = true;
    state.value = "idle";
  } catch {
    state.value = "error";
    modelInstallFailed.value = true;
    errorMessage.value =
      "The local model could not be installed. Check your network connection and available disk space.";
  }
}

async function stopListening() {
  turnComplete.value = true;
  state.value = "transcribing";
  try {
    await stopVoiceCapture();
  } catch {
    turnComplete.value = false;
    state.value = "error";
    errorMessage.value = "The local voice session could not be stopped cleanly.";
  }
}

function confirmDraftReview() {
  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    draftConfirmed.value = false;
    validationMessage.value = validation.reason;
    return;
  }
  draftText.value = validation.normalized;
  draftConfirmed.value = true;
  validationMessage.value = "";
  activePanel.value = "feedback";
}

function clearTranscript() {
  if (micBusy.value || feedbackLoading.value) {
    return;
  }
  stopSpeaking();
  transcript.value = [];
  draftText.value = "";
  draftConfirmed.value = false;
  turnComplete.value = false;
  validationMessage.value = "";
  feedback.value = "";
  feedbackModel.value = "";
  feedbackTranscript.value = "";
  feedbackError.value = "";
}

async function getFeedback() {
  if (feedbackLoading.value || micBusy.value) {
    return;
  }

  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    validationMessage.value = validation.reason;
    feedbackError.value = validation.reason;
    draftConfirmed.value = false;
    return;
  }
  if (!draftConfirmed.value) {
    feedbackError.value = "Confirm you have reviewed the transcript before requesting feedback.";
    return;
  }

  const text = validation.normalized;
  draftText.value = text;
  feedbackLoading.value = true;
  feedbackTranscript.value = text;
  feedback.value = "";
  feedbackModel.value = "";
  feedbackError.value = "";
  validationMessage.value = "";
  activePanel.value = "feedback";
  try {
    const result = await requestDemoFeedback(text);
    feedback.value = result.feedback;
    feedbackModel.value = result.model;
  } catch (error) {
    feedbackError.value =
      error instanceof Error ? error.message : "Qwen feedback could not be generated.";
    void refreshApiStatus();
  } finally {
    feedbackLoading.value = false;
  }
}

function speakFeedback(text: string) {
  if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language || "en-US";
    utterance.onstart = () => {
      assistantSpeaking.value = true;
    };
    utterance.onend = () => {
      assistantSpeaking.value = false;
    };
    utterance.onerror = () => {
      assistantSpeaking.value = false;
      feedbackError.value = "The system voice could not play this feedback.";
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

    <main class="mx-auto flex min-h-0 w-full max-w-[90rem] flex-1 flex-col gap-3 overflow-hidden px-4 py-3 sm:px-6 lg:px-8">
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
      <div class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            Human-supervised demo
          </p>
          <h1 class="mb-0 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
            Conversation
          </h1>
          <p class="mb-0 hidden text-xs text-slate-600 sm:block">
            Speak a turn, stop listening, review the transcript, then request feedback. Camera is optional and off until you start it.
          </p>
        </div>
        <div class="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-right">
          <span class="block text-[0.65rem] text-slate-500">Synthetic demo case</span>
          <strong class="text-sm text-slate-800">DEMO-014</strong>
        </div>
      </div>

      <div class="grid min-h-0 flex-1 gap-3 md:grid-cols-[minmax(0,1.9fr)_minmax(18rem,0.8fr)]">
        <TranscriptPanel
          :entries="transcript"
          :state="state"
          :turn-phase="turnPhase"
          :draft-text="draftText"
          :draft-confirmed="draftConfirmed"
          :validation-message="validationMessage"
          :feedback="feedback"
          :feedback-model="feedbackModel"
          :feedback-loading="feedbackLoading"
          :feedback-matches-transcript="feedbackMatchesTranscript"
          :assistant-speaking="assistantSpeaking"
          @update:draft-text="draftText = $event"
          @confirm-draft="confirmDraftReview"
          @clear-transcript="clearTranscript"
          @speak="speakFeedback"
          @stop-speaking="stopSpeaking"
        />

        <aside class="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden" aria-label="Conversation controls and tools">
          <div class="flex min-h-0 shrink-0 flex-col gap-3 overflow-y-auto max-h-[52%]">
            <VoicePanel
              :state="state"
              :turn-phase="turnPhase"
              :error-message="errorMessage"
              :assistant-speaking="assistantSpeaking"
              :model-progress="modelDownloadProgress"
              :model-installed="modelInstalled"
              :model-install-failed="modelInstallFailed"
              @install="installModel"
              @start="startListening"
              @stop="stopListening"
            />

            <CameraPanel @quality-cue="cameraQualityCue = $event" />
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
              Feedback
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
            :draft-confirmed="draftConfirmed"
            @request="getFeedback"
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

      <footer class="shrink-0 border-t border-slate-200 pt-2 text-[0.68rem] leading-4 text-slate-600">
        Synthetic demo only · Audio and camera frames stay on this device · Transcript text is sent to Qwen only after review, confirmation, and an explicit request · Camera never uploads silently · Recommendations are not actions · No robot controls are connected.
      </footer>
    </main>
  </div>
</template>

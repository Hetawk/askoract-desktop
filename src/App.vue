<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import ReviewPanels from "./components/ReviewPanels.vue";
import QwenFeedbackPanel from "./components/QwenFeedbackPanel.vue";
import TopBar from "./components/TopBar.vue";
import TranscriptPanel from "./components/TranscriptPanel.vue";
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
import type { TranscriptEntry, VoiceSessionState, VoiceUpdate } from "./types/voice";

const state = ref<VoiceSessionState>("idle");
const errorMessage = ref("");
const transcript = ref<TranscriptEntry[]>([]);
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
let unlisten: (() => void) | undefined;
let nextEntryId = 0;
let apiCheckRequestId = 0;

const feedbackMatchesTranscript = computed(
  () => feedbackTranscript.value === transcriptText.value,
);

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
  }
  if (update.state === "error") {
    errorMessage.value =
      update.errorCode === "microphone_permission_denied"
        ? "Microphone permission was denied. Allow AskOrAct Desktop in macOS System Settings."
        : update.errorCode === "model_missing"
          ? "The verified local Whisper model is not installed."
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

onMounted(async () => {
  void refreshApiStatus();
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
  unlisten?.();
  stopSpeaking();
});

async function startListening() {
  stopSpeaking();
  state.value = "requesting";
  errorMessage.value = "";
  try {
    await startVoiceCapture();
  } catch {
    state.value = "error";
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
  state.value = "transcribing";
  try {
    await stopVoiceCapture();
  } catch {
    state.value = "error";
    errorMessage.value = "The local voice session could not be stopped cleanly.";
  }
}

async function getFeedback() {
  if (feedbackLoading.value) {
    return;
  }
  const text = transcriptText.value;
  if (!text) {
    feedbackError.value = "Add synthetic demo transcript text before requesting feedback.";
    return;
  }

  feedbackLoading.value = true;
  feedbackTranscript.value = text;
  feedback.value = "";
  feedbackModel.value = "";
  feedbackError.value = "";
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
      <div class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <p class="mb-0 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            Human-supervised demo
          </p>
          <h1 class="mb-0 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
            Conversation
          </h1>
          <p class="mb-0 hidden text-xs text-slate-600 sm:block">
            Speak, review the live transcript, and choose the next step.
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
          :feedback="feedback"
          :feedback-model="feedbackModel"
          :feedback-loading="feedbackLoading"
          :feedback-matches-transcript="feedbackMatchesTranscript"
          :assistant-speaking="assistantSpeaking"
          @speak="speakFeedback"
          @stop-speaking="stopSpeaking"
        />

        <aside class="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden" aria-label="Conversation controls and tools">
          <VoicePanel
            :state="state"
            :error-message="errorMessage"
            :assistant-speaking="assistantSpeaking"
            :model-progress="modelDownloadProgress"
            :model-installed="modelInstalled"
            :model-install-failed="modelInstallFailed"
            @install="installModel"
            @start="startListening"
            @stop="stopListening"
          />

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
            :transcript="transcriptText"
            :loading="feedbackLoading"
            :error-message="feedbackError"
            :api-status="apiStatus"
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
          <ReviewPanels />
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
        Synthetic demo only · Audio stays on this device · Transcript text is sent to Qwen only after explicit confirmation and request · No actions or robot controls are connected.
      </footer>
    </main>
  </div>
</template>

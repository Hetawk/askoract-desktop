<script setup lang="ts">
import { isTauri } from "@tauri-apps/api/core";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { DownloadEvent, Update } from "@tauri-apps/plugin-updater";
import AdvancedSettingsSheet from "./components/AdvancedSettingsSheet.vue";
import BusyStatusStrip from "./components/BusyStatusStrip.vue";
import AppTour from "./components/AppTour.vue";
import EvidenceSourcesPanel from "./components/EvidenceSourcesPanel.vue";
import HelpView from "./components/HelpView.vue";
import ConnectionsView from "./components/visits/ConnectionsView.vue";
import IncomingPatientsView from "./components/visits/IncomingPatientsView.vue";
import { useVisitQueue } from "./composables/useVisitQueue";
import SessionsView from "./components/sessions/SessionsView.vue";
import SidebarNav from "./components/shell/SidebarNav.vue";
import {
  hasSeenTour,
  markTourSeen,
  persistSidebarCollapsed,
  readSidebarCollapsed,
  type AppView,
} from "./services/shellPrefs";
import { groupTurnsIntoSessions } from "./services/sessions";
import ModelPicker from "./components/ModelPicker.vue";
import CapturedPicturePanel from "./components/CapturedPicturePanel.vue";
import { usePictureCapture } from "./composables/usePictureCapture";
import FeedbackErrorNotice from "./components/FeedbackErrorNotice.vue";
import SparkStatusNotice from "./components/SparkStatusNotice.vue";
import CameraPanel, { type CameraDiagnosticsEvent } from "./components/CameraPanel.vue";
import CaseIntakePanel from "./components/CaseIntakePanel.vue";
import ClinicalToolsPanel from "./components/ClinicalToolsPanel.vue";
import KioskFlow from "./components/KioskFlow.vue";
import { readSurfaceMode, switchSurfaceMode } from "./services/surfaceMode";
import TopBar from "./components/TopBar.vue";
import TranscriptPanel from "./components/TranscriptPanel.vue";
import UpdateNotice from "./components/UpdateNotice.vue";
import VoicePanel, { type HeardHint, type VoiceDiagnosticsView } from "./components/VoicePanel.vue";
import { resolveWakePhrase } from "./config/wake";
import { agentStatusLabel, modelFailureMessage, validationReasonMessage } from "./i18n";
import { probeMediaDeviceDiagnostics, type MediaDeviceDiagnostics } from "./services/camera";
import type { CaseImageInput } from "./services/caseIntake";
import { parseModelFailure, WhisperModelError } from "./services/modelErrors";
import {
  getAudioDiagnostics,
  installLocalWhisperModel,
  openPrivacySettings,
  setSpeechInputPreferences,
  setWakePaused,
  startVoiceCapture,
  startWakeListening,
  stopVoiceCapture,
  stopWakeListening,
  subscribeToVoiceHeard,
  subscribeToVoiceLevels,
  subscribeToVoiceUpdates,
} from "./services/voice";
import {
  isSpeechSynthesisAvailable,
  persistAutoSpeak,
  readStoredAutoSpeak,
} from "./services/autoSpeak";
import { isConversationCloser } from "./services/conversationClose";
import {
  clearConversationTurns,
  loadConversationTurns,
  saveConversationTurn,
} from "./services/conversationStore";
import {
  buildArchivedTurn,
  shouldAutoRequestFeedback,
  type ConversationTurn,
} from "./services/conversationTurns";
import {
  FOLLOW_UP_CHECKIN_MS,
  MID_TURN_SILENCE_MS,
  resolveEmptyCaptureSilence,
  shouldFreezeIdleTimers,
  shouldOfferFollowUpCheckIn,
} from "./services/silenceUx";
import {
  persistSpeechLanguage,
  readStoredSpeechLanguage,
  speechLanguageToBcp47,
  type SpeechLanguage,
} from "./services/speechLanguage";
import { resolveSpeechEngine } from "./services/speech/engines";
import { pickSystemVoice } from "./services/speech/systemVoice";
import {
  pickSparkVoice,
  speechLanguageForLocale,
  systemVoiceMatchesLanguage,
} from "./services/voiceLanguage";
import {
  fetchModelStatus,
  resolveChatModel,
  stillConnecting,
  STARTUP_GRACE_MS,
  STARTUP_RETRY_MS,
  type ModelStatus,
} from "./services/modelStatus";
import {
  buildQueuedTurn,
  dequeueNextTurn,
  enqueueTurn,
  type QueuedTurn,
} from "./services/turnQueue";
import {
  cancelWhisperModelDownload,
  downloadWhisperModel,
  getWhisperModelStatus,
  isBrowserVoiceCaptureLimited,
  type WhisperModelPhase,
  type WhisperModelStatus,
} from "./services/whisperModel";
import { checkDemoApi } from "./services/feedback";
import { requestDemoFeedbackStreaming } from "./services/feedbackStream";
import { fetchConnectionStatus, type ConnectionStatus } from "./services/connections";
import {
  persistChatModel,
  persistSpeechInputModel,
  persistSpeechOutputEngine,
  persistSpeechOutputVoice,
  persistSystemSpeechVoice,
  hasStoredChatModel,
  readStoredChatModel,
  readStoredSpeechInputModel,
  readStoredSpeechOutputEngine,
  readStoredSpeechOutputVoice,
  readStoredSystemSpeechVoice,
  type ChatModel,
  type SpeechInputModel,
  type SpeechOutputEngine,
  type SparkVoice,
} from "./services/modelPreferences";
import {
  getSparkVoiceModels,
  synthesizeSparkSpeech,
} from "./services/sparkVoice";
import {
  sanitizeHeardHint,
  stripTranscriptNoise,
  validateTranscriptDraft,
} from "./services/transcriptValidation";
import {
  checkForDesktopUpdate,
  downloadDesktopUpdate,
  relaunchDesktopApp,
} from "./services/updates";
import {
  isWakeSpeechAvailable,
  WakePhraseListener,
} from "./services/wakePhrase";
import {
  FEEDBACK_RESEARCHING_AFTER_MS,
  resolveAgentUiStatus,
} from "./types/agentStatus";
import type {
  AudioDiagnostics,
  TranscriptEntry,
  VoiceHeardEvent,
  VoiceLevelUpdate,
  VoiceMode,
  VoiceSessionState,
  VoiceUpdate,
  WakeEngineKind,
  WakeEngineState,
} from "./types/voice";

/** How long the "Heard …" / silence status hint stays before fading out. */
const HEARD_HINT_MS = 5_000;
const BARGE_IN_STORAGE_KEY = "askoract.desktop.bargeIn";

function readStoredBargeIn(): boolean {
  if (typeof localStorage === "undefined") {
    return true;
  }
  try {
    const stored = localStorage.getItem(BARGE_IN_STORAGE_KEY);
    if (stored === "0" || stored === "false") {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

const { t, locale } = useI18n();
const nativeApp = isTauri();
/** Staff workspace by default; the patient kiosk is opt-in from the top bar. */
const kioskMode = ref(readSurfaceMode() === "kiosk");
const wakePhrase = resolveWakePhrase();
const webSpeechSupported = isWakeSpeechAvailable();

/** Latest accepted demo case image, shared with the imaging tools. */
const caseImage = ref<CaseImageInput | null>(null);

function handleCaseReady(payload: {
  hasImaging: boolean;
  reportText: string;
  image: CaseImageInput | null;
}) {
  caseImage.value = payload.image;
}

const state = ref<VoiceSessionState>("idle");
const errorMessage = ref("");
const transcript = ref<TranscriptEntry[]>([]);
/** Prior completed Q&A pairs; current turn lives in transcript/feedback. */
const conversationHistory = ref<ConversationTurn[]>([]);
/** Interim text for the chunk being spoken right now; replaced by the final chunk. */
const partialText = ref("");
/** Single wake-phrase experience; Talk remains the accessible fallback. */
const voiceMode = ref<VoiceMode>("wake");
const heardHint = ref<HeardHint | null>(null);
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
const sparkSpeechPreparing = ref(false);
const autoSpeakEnabled = ref(readStoredAutoSpeak());
const bargeInEnabled = ref(readStoredBargeIn());
const speechLanguage = ref<SpeechLanguage>(readStoredSpeechLanguage());
const chatModel = ref<ChatModel>(readStoredChatModel());
const appView = ref<AppView>("conversation");
const visitQueue = useVisitQueue();
const waitingCount = computed(
  () => visitQueue.visits.value.filter((visit) => visit.status === "waiting").length,
);
const historyLoaded = ref(false);
const sidebarCollapsed = ref(readSidebarCollapsed());
// First run shows the tour once; unit tests drive the workspace directly.
const tourOpen = ref(import.meta.env.MODE !== "test" && !hasSeenTour());
const sessionCount = computed(
  () => groupTurnsIntoSessions(conversationHistory.value).length,
);

function setSidebarCollapsed(collapsed: boolean) {
  sidebarCollapsed.value = collapsed;
  persistSidebarCollapsed(collapsed);
}

function closeTour() {
  tourOpen.value = false;
  markTourSeen();
}

const picture = usePictureCapture(() => (locale.value === "zh-CN" ? "zh-CN" : "en"));
const modelStatus = ref<ModelStatus | null>(null);
const modelStatusChecking = ref(false);
const speechInputModel = ref<SpeechInputModel>(readStoredSpeechInputModel());
const speechOutputEngine = ref<SpeechOutputEngine>(readStoredSpeechOutputEngine());
const speechOutputVoice = ref(readStoredSpeechOutputVoice());
const systemSpeechVoice = ref(readStoredSystemSpeechVoice());
const systemVoices = ref<Array<{ id: string; label: string }>>([]);
const sparkVoices = ref<SparkVoice[]>([]);
const sparkWhisperAvailable = ref(false);
const sparkKokoroAvailable = ref(false);
/** The engine that will speak the next reply, or null when none can. */
function currentSpeechEngine() {
  // Checked each time: system voices can appear after start-up.
  return resolveSpeechEngine(speechOutputEngine.value, {
    "kokoro-spark": nativeApp && sparkKokoroAvailable.value,
    system: isSpeechSynthesisAvailable(),
  });
}
const turnQueue = ref<QueuedTurn[]>([]);
const queueNotice = ref("");
const feedbackElapsedMs = ref(0);
const modelDownloadProgress = ref<number | null>(null);
const modelInstalled = ref(false);
const modelDownloaded = ref(false);
const modelPhase = ref<WhisperModelPhase | null>(null);
const modelInstallFailed = ref(false);
const browserCaptureLimited = isBrowserVoiceCaptureLimited();
let modelPollTimer: number | undefined;
let sparkVoiceCheckTimer: number | undefined;
const turnComplete = ref(false);
/** After a reply, briefly listen for the next utterance without the wake phrase. */
const followUpListening = ref(false);
const updateStatus = ref<
  "hidden" | "available" | "downloading" | "ready" | "error"
>("hidden");
const updateVersion = ref("");
const updateProgress = ref<number | null>(null);
const updateErrorMessage = ref("");
/** Staged update waiting for app-only restart (not an OS reboot). */
let updateReadyPendingRestart = false;
const wakeArmed = ref(false);
const wakeError = ref("");

const micLevel = ref(0);
const speechActive = ref(false);
const wakeDeviceName = ref("");
const wakeEngineState = ref<WakeEngineState>("stopped");
const wakeEngineError = ref("");
const mediaDiagnostics = ref<MediaDeviceDiagnostics | null>(null);
const audioDiagnostics = ref<AudioDiagnostics | null>(null);
const cameraDiag = ref<CameraDiagnosticsEvent | null>(null);
const cameraPanelRef = ref<InstanceType<typeof CameraPanel> | null>(null);

let unlistenUpdates: (() => void) | undefined;
let unlistenLevels: (() => void) | undefined;
let unlistenHeard: (() => void) | undefined;
let heardHintTimer: number | undefined;
let updateCheckTimer: number | undefined;
let availableUpdate: Update | null = null;
let dismissedUpdateVersion = "";
let checkingForUpdate = false;
let nextEntryId = 0;
/** Final transcript chunks received in the current turn (0 = nothing usable heard). */
let turnSegmentCount = 0;
let apiCheckRequestId = 0;
let silenceTimer: number | undefined;
let followUpCheckInTimer: number | undefined;
let feedbackElapsedTimer: number | undefined;
let wakeListener: WakePhraseListener | null = null;
let feedbackRequestId = 0;
let autoFeedbackPending = false;
let followUpCheckInOffered = false;
/** Auto-speak first; open follow-up capture when TTS ends or barge-in starts. */
let pendingFollowUpAfterSpeak = false;
let sparkSpeechAudio: HTMLAudioElement | null = null;
let sparkSpeechObjectUrl: string | null = null;
let sparkSpeechRequestId = 0;

const feedbackMatchesTranscript = computed(() => {
  const draft = draftText.value.trim();
  // Empty draft while idle/follow-up still shows the last reply — not a stale warning.
  if (!draft) {
    return true;
  }
  return feedbackTranscript.value === draft;
});

const micBusy = computed(
  () =>
    state.value === "listening" ||
    state.value === "requesting" ||
    state.value === "transcribing",
);

/** Draft/Talk stay usable while feedback loads so the next turn can queue. */
const inputLocked = computed(
  () =>
    micBusy.value ||
    assistantSpeaking.value ||
    state.value === "checking_model" ||
    state.value === "installing_model",
);

const idleTimersFrozen = computed(() =>
  shouldFreezeIdleTimers({
    assistantSpeaking: assistantSpeaking.value,
    feedbackLoading: feedbackLoading.value,
    queuedCount: turnQueue.value.length,
    voiceBusy:
      state.value === "transcribing" ||
      state.value === "requesting" ||
      state.value === "checking_model" ||
      state.value === "installing_model",
  }),
);

const wakePauseRequired = computed(
  () =>
    feedbackLoading.value ||
    assistantSpeaking.value ||
    sparkSpeechPreparing.value ||
    state.value === "checking_model" ||
    state.value === "installing_model",
);

const wakeEngine = computed<WakeEngineKind>(() => {
  if (nativeApp) {
    if (!modelInstalled.value || wakeEngineState.value === "unavailable") {
      return "unavailable";
    }
    return "local-whisper";
  }
  return webSpeechSupported ? "web-speech" : "unavailable";
});

const wakeSupported = computed(() =>
  nativeApp ? modelInstalled.value && wakeEngineState.value !== "unavailable" : webSpeechSupported,
);

const diagnosticsSnapshot = computed<VoiceDiagnosticsView>(() => {
  const nativeAudio = audioDiagnostics.value;
  let micPermission: PermissionState | "unsupported" =
    mediaDiagnostics.value?.micPermission ?? "unsupported";
  if (nativeApp && nativeAudio) {
    if (nativeAudio.micAvailable) {
      micPermission = "granted";
    } else if (nativeAudio.micError === "microphone_permission_denied") {
      micPermission = "denied";
    }
  }

  let cameraPermission: PermissionState | "unsupported" =
    mediaDiagnostics.value?.cameraPermission ?? "unsupported";
  if (cameraDiag.value?.state === "denied") {
    cameraPermission = "denied";
  }

  const activeMic =
    wakeDeviceName.value ||
    nativeAudio?.micDeviceName ||
    mediaDiagnostics.value?.mics[0] ||
    "";
  const activeCamera =
    cameraDiag.value?.activeDeviceLabel ||
    mediaDiagnostics.value?.cameras[0] ||
    "";

  const errorParts: string[] = [];
  if (cameraDiag.value?.rawErrorName) {
    const camMsg = cameraDiag.value.rawErrorMessage
      ? `${cameraDiag.value.rawErrorName}: ${cameraDiag.value.rawErrorMessage}`
      : cameraDiag.value.rawErrorName;
    errorParts.push(camMsg);
  }
  const voiceErr =
    wakeEngineError.value || nativeAudio?.lastError || wakeError.value;
  if (voiceErr) {
    errorParts.push(voiceErr);
  }

  return {
    micPermission,
    cameraPermission,
    activeMic,
    activeCamera,
    wakeEngine: wakeEngine.value,
    wakeState: nativeApp
      ? wakeEngineState.value
      : wakeArmed.value
        ? "listening"
        : "stopped",
    lastError: errorParts.join(" · "),
  };
});

/** Honest status — never claims wake is ready when native mic/wake is unavailable. */
const agentStatus = computed(() =>
  resolveAgentUiStatus({
    voiceState: state.value,
    feedbackLoading: feedbackLoading.value,
    feedbackElapsedMs: feedbackElapsedMs.value,
    assistantSpeaking: assistantSpeaking.value,
    wakeUnavailable:
      nativeApp && modelInstalled.value && wakeEngineState.value === "unavailable",
  }),
);

const agentStatusLabelText = computed(() =>
  agentStatusLabel(
    t,
    agentStatus.value,
    wakePhrase,
    voiceMode.value,
    followUpListening.value,
  ),
);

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

watch(locale, (next) => {
  void applyWindowTitle();
  // English and Chinese are both primary: speech follows the screen language.
  // It can still be set on its own in Advanced settings.
  setSpeechLanguage(speechLanguageForLocale(next));
});

watch(draftText, () => {
  validationMessage.value = "";
  if (!feedbackLoading.value) {
    feedbackError.value = "";
  }
});

watch(wakePauseRequired, (paused) => {
  if (nativeApp) {
    void setWakePaused(paused);
  }
});

watch(inputLocked, (locked) => {
  if (nativeApp) {
    return;
  }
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

function clearFollowUpCheckInTimer() {
  if (followUpCheckInTimer !== undefined) {
    window.clearTimeout(followUpCheckInTimer);
    followUpCheckInTimer = undefined;
  }
}

function clearFeedbackElapsedTimer() {
  if (feedbackElapsedTimer !== undefined) {
    window.clearTimeout(feedbackElapsedTimer);
    feedbackElapsedTimer = undefined;
  }
  feedbackElapsedMs.value = 0;
}

function startFeedbackElapsedTimer() {
  clearFeedbackElapsedTimer();
  feedbackElapsedMs.value = 0;
  feedbackElapsedTimer = window.setTimeout(() => {
    feedbackElapsedMs.value = FEEDBACK_RESEARCHING_AFTER_MS;
    feedbackElapsedTimer = undefined;
  }, FEEDBACK_RESEARCHING_AFTER_MS);
}

function scheduleSilenceEnd() {
  clearSilenceTimer();
  if (state.value !== "listening" || idleTimersFrozen.value) {
    return;
  }
  // Mid-turn end-of-speech timeout stays short; follow-up idle is separate (Rust + check-in).
  silenceTimer = window.setTimeout(() => {
    if (state.value === "listening" && !idleTimersFrozen.value) {
      void stopListening();
    }
  }, MID_TURN_SILENCE_MS);
}

function scheduleFollowUpCheckIn() {
  clearFollowUpCheckInTimer();
  if (
    !shouldOfferFollowUpCheckIn({
      followUpListening: followUpListening.value,
      alreadyOffered: followUpCheckInOffered,
      frozen: idleTimersFrozen.value,
    })
  ) {
    return;
  }
  followUpCheckInTimer = window.setTimeout(() => {
    followUpCheckInTimer = undefined;
    if (
      !followUpListening.value ||
      idleTimersFrozen.value ||
      followUpCheckInOffered ||
      turnSegmentCount > 0
    ) {
      return;
    }
    followUpCheckInOffered = true;
    // One soft check-in only — wake-wait itself stays silent forever.
    showHeardHint("soft_reprompt", t("agent.followUpCheckIn"));
  }, FOLLOW_UP_CHECKIN_MS);
}

function clearHeardHint() {
  if (heardHintTimer !== undefined) {
    window.clearTimeout(heardHintTimer);
    heardHintTimer = undefined;
  }
  heardHint.value = null;
}

function showHeardHint(kind: HeardHint["kind"], text = "") {
  clearHeardHint();
  heardHint.value = { kind, text };
  heardHintTimer = window.setTimeout(() => {
    heardHintTimer = undefined;
    heardHint.value = null;
  }, HEARD_HINT_MS);
}

/** Wake listening decoded speech that was not the wake phrase: show it briefly. */
function handleVoiceHeard(event: VoiceHeardEvent) {
  if (voiceMode.value !== "wake" || state.value !== "idle" || inputLocked.value) {
    return;
  }
  const text = sanitizeHeardHint(event.text ?? "");
  if (text) {
    showHeardHint("wake_miss", text);
  }
}

function syncDraftFromTranscript() {
  draftText.value = transcriptText.value;
}

/** Move the latest Q&A into history so a new turn can start cleanly. */
function archiveCurrentTurnIfReady() {
  const archived = buildArchivedTurn({
    id: `turn-${++nextEntryId}`,
    userText: feedbackTranscript.value || draftText.value,
    feedback: feedback.value,
    model: feedbackModel.value,
    mode: voiceMode.value,
    createdAt: Date.now(),
  });
  if (!archived) {
    return false;
  }
  conversationHistory.value = [...conversationHistory.value, archived];
  void saveConversationTurn(archived).catch(() => {
    // Local persistence failure must not block the live turn.
  });
  return true;
}

/** Clear only the in-progress turn; history stays visible. */
function clearCurrentTurnFields() {
  transcript.value = [];
  draftText.value = "";
  partialText.value = "";
  turnSegmentCount = 0;
  turnComplete.value = false;
  autoFeedbackPending = false;
  feedback.value = "";
  feedbackModel.value = "";
  feedbackTranscript.value = "";
  validationMessage.value = "";
  feedbackError.value = "";
}

/** Start a fresh capture slot after wake / Talk / follow-up arming. */
function prepareFreshTurn() {
  if (feedback.value.trim() && (feedbackTranscript.value.trim() || draftText.value.trim())) {
    archiveCurrentTurnIfReady();
  }
  clearCurrentTurnFields();
  clearHeardHint();
}

function mapVoiceErrorCode(errorCode?: string): string {
  switch (errorCode) {
    case "microphone_permission_denied":
      return t("errors.micDenied");
    case "microphone_unavailable":
      return t("voice.wakeMicUnavailable");
    case "model_missing":
      return t("errors.modelMissing");
    case "transcription_overloaded":
      return t("errors.transcriptionOverloaded");
    case "spark_whisper_timeout":
      return t("errors.sparkWhisperTimeout");
    case "spark_whisper_unavailable":
      return t("errors.sparkWhisperUnavailable");
    case "spark_whisper_failed":
    case "spark_whisper_invalid_response":
      return t("errors.sparkWhisperFailed");
    default:
      return t("errors.voiceStopped");
  }
}

function handleVoiceLevel(levelUpdate: VoiceLevelUpdate) {
  micLevel.value = levelUpdate.level;
  speechActive.value = levelUpdate.speechActive;
  // Barge-in: stop TTS when the user starts talking over a spoken reply.
  // stopSpeaking also opens any deferred follow-up capture window.
  if (
    bargeInEnabled.value &&
    levelUpdate.speechActive &&
    assistantSpeaking.value
  ) {
    stopSpeaking({ resumeWake: false });
  }
  if (levelUpdate.deviceName) {
    wakeDeviceName.value = levelUpdate.deviceName;
  }
  wakeEngineState.value = levelUpdate.wakeState;
  if (levelUpdate.speechActive && state.value === "listening") {
    // The user is clearly still talking; do not end the turn on a stale timer.
    scheduleSilenceEnd();
  }
  if (levelUpdate.errorCode) {
    wakeEngineError.value = levelUpdate.errorCode;
  } else if (levelUpdate.wakeState !== "unavailable") {
    wakeEngineError.value = "";
  }
}

function handleVoiceUpdate(update: VoiceUpdate) {
  if (update.partial) {
    // Interim words for the chunk still being spoken: show them live (and in
    // the draft), keep listening, and leave finals to the completed segment.
    // Accept during brief capture-state transitions (mic already open) so the
    // Live transcript does not go blank between requesting → listening ticks.
    const interim = update.text ? stripTranscriptNoise(update.text) : "";
    const captureOpen =
      micBusy.value ||
      state.value === "listening" ||
      state.value === "requesting" ||
      state.value === "transcribing";
    if (interim && captureOpen) {
      state.value = "listening";
      partialText.value = interim;
      const committed = transcriptText.value;
      draftText.value = committed ? `${committed} ${interim}`.trim() : interim;
      scheduleSilenceEnd();
    }
    return;
  }

  if (update.wakeTriggered) {
    stopSpeaking();
    clearSilenceTimer();
    followUpListening.value = false;
    prepareFreshTurn();
    errorMessage.value = "";
    wakeError.value = "";
    // Native wake already opened MODE_TURN; clear any TTS/feedback pause so
    // live partials are not discarded while the UI shows Listening.
    if (nativeApp) {
      void setWakePaused(false);
    }
  }

  state.value = update.state;
  if (update.progress !== undefined && update.state === "installing_model") {
    modelDownloadProgress.value = update.progress;
  }

  const cleanedSegment = update.text ? stripTranscriptNoise(update.text) : "";
  if (cleanedSegment) {
    if (inputLocked.value && !micBusy.value && state.value !== "transcribing") {
      // Ignore stray segments while thinking/speaking.
      return;
    }
    stopSpeaking();
    if (!feedbackLoading.value) {
      feedbackError.value = "";
    }
    // First speech in a follow-up/Talk turn: isolate from any leftover draft.
    if (turnSegmentCount === 0 && !update.wakeTriggered) {
      if (feedback.value.trim()) {
        archiveCurrentTurnIfReady();
      }
      transcript.value = [];
      draftText.value = "";
      feedback.value = "";
      feedbackModel.value = "";
      feedbackTranscript.value = "";
    }
    partialText.value = "";
    turnSegmentCount += 1;
    followUpListening.value = false;
    transcript.value.push({
      id: `segment-${++nextEntryId}`,
      text: cleanedSegment,
    });
    if (!turnComplete.value || state.value === "listening" || state.value === "transcribing") {
      draftText.value = transcriptText.value;
    }
    // Natural end-of-turn: after the last heard chunk, silence ends the turn.
    if (state.value === "listening") {
      scheduleSilenceEnd();
    }
  } else if (update.wakeTriggered && state.value === "listening") {
    // After bare "Hey Acuract", keep the mic open for the Rust idle window.
    // Mid-turn silence only starts once real speech arrives (partial/final).
    clearSilenceTimer();
  }

  if (update.turnEnded) {
    clearSilenceTimer();
    clearFollowUpCheckInTimer();
    partialText.value = "";
    syncDraftFromTranscript();
    const wasFollowUp = followUpListening.value;
    const silenceOutcome = resolveEmptyCaptureSilence({
      followUpListening: wasFollowUp,
      turnSegmentCount,
    });
    followUpListening.value = false;
    followUpCheckInOffered = false;
    // Restore TTS/feedback pause for idle wake after an intentional capture.
    if (nativeApp) {
      void setWakePaused(wakePauseRequired.value);
    }

    // Graceful close: real post-reply “thank you” / “that’s all” — no /v1/feedback.
    if (
      wasFollowUp &&
      turnSegmentCount > 0 &&
      isConversationCloser(transcriptText.value || draftText.value)
    ) {
      turnComplete.value = false;
      autoFeedbackPending = false;
      clearCurrentTurnFields();
      showHeardHint(
        "follow_up_idle",
        t("agent.conversationClosed", { phrase: wakePhrase }),
      );
      if (autoSpeakEnabled.value) {
        speakFeedback(t("agent.youreWelcome"), { auto: true, closerAck: true });
      }
      armWakeIfReady();
    } else if (turnSegmentCount === 0) {
      turnComplete.value = false;
      autoFeedbackPending = false;
      if (silenceOutcome === "follow_up_idle") {
        showHeardHint(
          "follow_up_idle",
          t("agent.followUpIdle", { phrase: wakePhrase }),
        );
      } else if (silenceOutcome === "mid_turn_no_speech") {
        // Soft “didn’t catch that” once — never invent a turn from phantoms.
        showHeardHint(
          "no_speech",
          t("agent.didntCatchThat", { phrase: wakePhrase }),
        );
      }
    } else if (shouldAutoRequestFeedback(turnSegmentCount)) {
      turnComplete.value = true;
      autoFeedbackPending = false;
      if (feedbackLoading.value) {
        enqueueDraftTurn("voice");
      } else {
        void requestFeedback({ auto: true });
      }
    } else {
      turnComplete.value = false;
      autoFeedbackPending = false;
    }
  } else if (update.state === "idle" && turnComplete.value) {
    syncDraftFromTranscript();
    if (autoFeedbackPending && shouldAutoRequestFeedback(turnSegmentCount)) {
      autoFeedbackPending = false;
      void requestFeedback({ auto: true });
    }
  }

  if (
    update.state === "idle" &&
    !turnComplete.value &&
    !inputLocked.value &&
    !followUpListening.value
  ) {
    armWakeIfReady();
  }

  if (update.state === "error") {
    turnComplete.value = false;
    autoFeedbackPending = false;
    followUpListening.value = false;
    clearSilenceTimer();
    partialText.value = "";
    errorMessage.value = mapVoiceErrorCode(update.errorCode);
    if (
      nativeApp &&
      (update.errorCode === "microphone_permission_denied" ||
        update.errorCode === "microphone_unavailable" ||
        update.errorCode === "microphone_capture_failed")
    ) {
      wakeEngineState.value = "unavailable";
      wakeEngineError.value = update.errorCode;
      void refreshDiagnostics();
    } else {
      armWakeIfReady();
    }
  }
}

async function ensureNativeWakeRunning() {
  if (!nativeApp || !modelInstalled.value || voiceMode.value !== "wake") {
    return;
  }
  try {
    await startWakeListening(
      wakePhrase,
      speechInputModel.value,
      speechLanguage.value,
    );
    await setWakePaused(wakePauseRequired.value);
    if (wakeEngineState.value === "stopped" || wakeEngineState.value === "unavailable") {
      wakeEngineState.value = wakePauseRequired.value ? "paused" : "listening";
    }
    wakeEngineError.value = "";
  } catch (err) {
    const code = err instanceof Error ? err.message : "microphone_unavailable";
    wakeEngineState.value = "unavailable";
    wakeEngineError.value = code;
    if (!errorMessage.value) {
      errorMessage.value = mapVoiceErrorCode(code);
    }
  }
  await refreshDiagnostics();
}

function disarmWake() {
  wakeListener?.stop();
  wakeArmed.value = false;
}

function armWakeIfReady() {
  if (nativeApp) {
    if (modelInstalled.value && wakeEngineState.value === "stopped") {
      void ensureNativeWakeRunning();
    }
    return;
  }
  if (inputLocked.value || !webSpeechSupported) {
    disarmWake();
    return;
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

async function retryWakeEngine() {
  errorMessage.value = "";
  wakeError.value = "";
  wakeEngineError.value = "";
  wakeEngineState.value = "stopped";
  if (nativeApp) {
    if (state.value === "error" || state.value === "unavailable") {
      state.value = modelInstalled.value ? "idle" : "model_missing";
    }
    await ensureNativeWakeRunning();
    await refreshDiagnostics();
  } else {
    armWakeIfReady();
  }
}

async function refreshDiagnostics() {
  const [media, audio] = await Promise.all([
    probeMediaDeviceDiagnostics().catch(() => null),
    getAudioDiagnostics().catch(() => null),
  ]);
  mediaDiagnostics.value = media;
  audioDiagnostics.value = audio;
  if (nativeApp && audio) {
    if (audio.micDeviceName && !wakeDeviceName.value) {
      wakeDeviceName.value = audio.micDeviceName;
    }
    if (!audio.micAvailable) {
      wakeEngineState.value = "unavailable";
      wakeEngineError.value = audio.micError || audio.lastError || "";
    }
  }
}

async function openDevicePrivacySettings(target: "camera" | "microphone") {
  try {
    await openPrivacySettings(target);
  } catch {
    // Ignore outside desktop platforms.
  }
}

function handleCameraDiagnostics(info: CameraDiagnosticsEvent) {
  cameraDiag.value = info;
}

function retryCameraPreview() {
  void cameraPanelRef.value?.retryCamera();
}

async function refreshApiStatus() {
  const requestId = ++apiCheckRequestId;
  apiStatus.value = "checking";
  const connected = await checkDemoApi();
  if (requestId === apiCheckRequestId) {
    apiStatus.value = connected ? "connected" : "disconnected";
    // Independent checks run side by side, not one after another.
    void refreshChatModelStatus();
    void refreshConnections();
  }
}

const connections = ref<ConnectionStatus | null>(null);
async function refreshConnections() {
  const status = await fetchConnectionStatus();
  // Same grace at start as the model notice: "checking", not "not reachable".
  if (status && !status.model && Date.now() - appStartedAt < STARTUP_GRACE_MS) {
    connections.value = null;
    window.setTimeout(() => void refreshConnections(), STARTUP_RETRY_MS);
    return;
  }
  connections.value = status;
}

const appStartedAt = Date.now();
let chatModelStatusRequestId = 0;
async function refreshChatModelStatus() {
  const requestId = ++chatModelStatusRequestId;
  modelStatusChecking.value = true;
  const status = await fetchModelStatus();
  if (requestId !== chatModelStatusRequestId) {
    return;
  }
  // While the tunnel is still coming up, keep the last good answer and look again soon.
  if (stillConnecting(chatModel.value, status, Date.now() - appStartedAt)) {
    window.setTimeout(() => void refreshChatModelStatus(), STARTUP_RETRY_MS);
    return;
  }
  modelStatus.value = status;
  modelStatusChecking.value = false;
  // Until the user picks one, follow the default the API reports (from test results).
  if (status && !hasStoredChatModel()) {
    chatModel.value = status.defaultModel;
  }
  const resolved = resolveChatModel(chatModel.value, status);
  if (resolved !== chatModel.value) {
    setChatModel(resolved);
  }
}

let sparkVoiceCheckRequestId = 0;
async function refreshSparkVoiceModels() {
  const requestId = ++sparkVoiceCheckRequestId;
  if (!nativeApp) {
    sparkWhisperAvailable.value = false;
    sparkKokoroAvailable.value = false;
    sparkVoices.value = [];
    return;
  }
  try {
    const models = await getSparkVoiceModels();
    if (requestId !== sparkVoiceCheckRequestId) {
      return;
    }
    sparkWhisperAvailable.value = models.speechToText === "whisper-base";
    sparkKokoroAvailable.value =
      models.textToSpeech === "kokoro-82m" && models.voices.length > 0;
    sparkVoices.value = models.voices;
    if (
      models.voices.length > 0 &&
      !models.voices.some((voice) => voice.id === speechOutputVoice.value)
    ) {
      setSpeechOutputVoice(models.voices[0].id);
    }
    alignVoicesWithSpeechLanguage();
  } catch {
    if (requestId === sparkVoiceCheckRequestId) {
      sparkWhisperAvailable.value = false;
      sparkKokoroAvailable.value = false;
      sparkVoices.value = [];
    }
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
  updateReadyPendingRestart = false;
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
    await downloadDesktopUpdate(availableUpdate, onProgress);
    updateProgress.value = 100;
    updateReadyPendingRestart = true;
    updateStatus.value = "ready";
    availableUpdate = null;
  } catch {
    updateErrorMessage.value = t("errors.updateInstallFailed");
    updateStatus.value = "error";
  }
}

async function restartDesktopForUpdate() {
  try {
    await relaunchDesktopApp();
  } catch {
    updateErrorMessage.value = t("errors.updateInstallFailed");
    updateStatus.value = "error";
  }
}

function deferDesktopUpdateRestart() {
  updateReadyPendingRestart = false;
  updateStatus.value = "hidden";
  updateProgress.value = null;
}

async function dismissAvailableUpdate() {
  if (updateStatus.value === "ready") {
    deferDesktopUpdateRestart();
    return;
  }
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
  if (updateReadyPendingRestart) {
    updateErrorMessage.value = "";
    updateStatus.value = "ready";
    return;
  }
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
  if (nativeApp && status.installed) {
    void ensureNativeWakeRunning();
  } else {
    armWakeIfReady();
  }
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
  if (kioskMode.value) {
    return;
  }
  // The staff queue polls only in the workspace, and never in unit tests.
  if (import.meta.env.MODE !== "test") {
    visitQueue.start();
  }
  window.addEventListener("keydown", onKeydown);
  refreshSystemVoices();
  window.speechSynthesis?.addEventListener("voiceschanged", refreshSystemVoices);
  void applyWindowTitle();
  void refreshApiStatus();
  void refreshSparkVoiceModels();
  sparkVoiceCheckTimer = window.setInterval(() => {
    void refreshSparkVoiceModels();
    void refreshChatModelStatus();
    void refreshConnections();
  }, 30_000);
  try {
    const storedTurns = await loadConversationTurns();
    if (storedTurns.length > 0) {
      conversationHistory.value = storedTurns;
      const maxId = storedTurns.reduce((max, turn) => {
        const match = /^turn-(\d+)$/.exec(turn.id);
        if (!match) {
          return max;
        }
        return Math.max(max, Number(match[1]) || 0);
      }, 0);
      nextEntryId = Math.max(nextEntryId, maxId);
    }
  } catch {
    // History is best-effort; live capture continues without it.
  } finally {
    historyLoaded.value = true;
  }
  if (nativeApp) {
    void checkForAppUpdate();
    updateCheckTimer = window.setInterval(() => {
      void checkForAppUpdate();
    }, 24 * 60 * 60 * 1000);
  }
  try {
    unlistenUpdates = await subscribeToVoiceUpdates(handleVoiceUpdate);
    unlistenHeard = await subscribeToVoiceHeard(handleVoiceHeard);
    if (nativeApp) {
      unlistenLevels = await subscribeToVoiceLevels(handleVoiceLevel);
    }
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
  if (nativeApp) {
    if (modelInstalled.value && voiceMode.value === "wake") {
      await ensureNativeWakeRunning();
    } else {
      await refreshDiagnostics();
    }
  } else {
    armWakeIfReady();
    void refreshDiagnostics();
  }
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeydown);
  window.speechSynthesis?.removeEventListener("voiceschanged", refreshSystemVoices);
  clearSilenceTimer();
  clearHeardHint();
  stopModelPoll();
  if (sparkVoiceCheckTimer !== undefined) {
    window.clearInterval(sparkVoiceCheckTimer);
  }
  disarmWake();
  wakeListener = null;
  if (nativeApp) {
    void stopWakeListening();
  }
  if (updateCheckTimer !== undefined) {
    window.clearInterval(updateCheckTimer);
  }
  unlistenUpdates?.();
  unlistenLevels?.();
  unlistenHeard?.();
  clearFollowUpCheckInTimer();
  clearFeedbackElapsedTimer();
  stopSpeaking();
});

async function startListening(opts: { fromWake?: boolean; fromFollowUp?: boolean } = {}) {
  if (inputLocked.value && state.value !== "idle" && state.value !== "error") {
    return;
  }
  // Talk / wake / follow-up takes the mic; do not leave a deferred follow-up pending.
  pendingFollowUpAfterSpeak = false;
  // Allow Talk while feedback loads so the finished utterance can queue.
  stopSpeaking({ resumeWake: false });
  disarmWake();
  clearSilenceTimer();
  clearFollowUpCheckInTimer();
  if (opts.fromFollowUp) {
    clearHeardHint();
    partialText.value = "";
    turnSegmentCount = 0;
    followUpListening.value = true;
    followUpCheckInOffered = false;
  } else {
    followUpListening.value = false;
    followUpCheckInOffered = false;
  }
  const previousTurnComplete = turnComplete.value;
  validationMessage.value = "";
  feedbackError.value = "";
  wakeError.value = "";
  state.value = "requesting";
  errorMessage.value = "";
  try {
    // Force-unpause before capture so Talk-during-thinking / barge-in races do
    // not leave the Rust worker discarding audio under wake_paused.
    if (nativeApp) {
      await setWakePaused(false);
    }
    await startVoiceCapture(speechInputModel.value, speechLanguage.value);
    // Only clear after capture actually starts so a failed Talk keeps the draft.
    // Native wake already prepared via wakeTriggered.
    if (!opts.fromFollowUp && (!opts.fromWake || !nativeApp)) {
      prepareFreshTurn();
    }
    turnComplete.value = false;
    autoFeedbackPending = false;
  } catch {
    turnComplete.value = previousTurnComplete;
    followUpListening.value = false;
    errorMessage.value = opts.fromWake
      ? t("errors.wakeNeedsWhisper")
      : t("errors.voiceNeedsDesktop");
    state.value = modelInstalled.value ? "error" : "model_missing";
    armWakeIfReady();
  }
}

/** After a reply in wake mode, open a short follow-up listen window (no wake phrase). */
async function beginFollowUpListening() {
  if (!nativeApp || voiceMode.value !== "wake") {
    armWakeIfReady();
    return;
  }
  try {
    await startListening({ fromFollowUp: true });
    scheduleFollowUpCheckIn();
  } catch {
    followUpListening.value = false;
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
  // Esc / Stop during an empty follow-up should idle, not re-submit the last draft.
  const endEmptyFollowUp = followUpListening.value && turnSegmentCount === 0;
  turnComplete.value = !endEmptyFollowUp && turnSegmentCount > 0;
  autoFeedbackPending = turnComplete.value;
  state.value = "transcribing";
  try {
    await stopVoiceCapture();
    if (nativeApp) {
      await setWakePaused(wakePauseRequired.value);
    }
  } catch {
    turnComplete.value = false;
    autoFeedbackPending = false;
    followUpListening.value = false;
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
  followUpListening.value = false;
  clearCurrentTurnFields();
  armWakeIfReady();
}

async function clearPersistedHistory() {
  if (inputLocked.value) {
    return;
  }
  conversationHistory.value = [];
  try {
    await clearConversationTurns();
  } catch {
    // Keep UI cleared even if durable delete fails.
  }
}

function enqueueDraftTurn(source: "voice" | "typed") {
  const turn = buildQueuedTurn({
    id: `queued-${++nextEntryId}`,
    text: draftText.value,
    source,
  });
  if (!turn) {
    return false;
  }
  turnQueue.value = enqueueTurn(turnQueue.value, turn);
  queueNotice.value = t("agent.queuedNext", { count: turnQueue.value.length });
  showHeardHint("queued", queueNotice.value);
  draftText.value = "";
  transcript.value = [];
  partialText.value = "";
  turnSegmentCount = 0;
  turnComplete.value = false;
  return true;
}

function processQueuedTurnIfAny() {
  const { next, rest } = dequeueNextTurn(turnQueue.value);
  turnQueue.value = rest;
  if (!next) {
    queueNotice.value = "";
    return;
  }
  queueNotice.value =
    rest.length > 0 ? t("agent.queuedNext", { count: rest.length }) : "";
  draftText.value = next.text;
  transcript.value = [
    { id: `segment-${++nextEntryId}`, text: next.text },
  ];
  turnSegmentCount = 1;
  turnComplete.value = true;
  void requestFeedback({ auto: true });
}

async function requestFeedback(opts: { auto?: boolean } = {}) {
  if (micBusy.value || assistantSpeaking.value) {
    return;
  }
  if (feedbackLoading.value) {
    enqueueDraftTurn(opts.auto ? "voice" : "typed");
    return;
  }

  const validation = validateTranscriptDraft(draftText.value);
  if (!validation.ok) {
    const reason = validationReasonMessage(t, validation.code);
    validationMessage.value = reason;
    feedbackError.value = reason;
    armWakeIfReady();
    return;
  }

  const text = validation.normalized;
  draftText.value = text;
  const requestId = ++feedbackRequestId;
  feedbackLoading.value = true;
  startFeedbackElapsedTimer();
  followUpListening.value = false;
  clearFollowUpCheckInTimer();
  feedbackTranscript.value = text;
  feedback.value = "";
  feedbackModel.value = "";
  feedbackError.value = "";
  validationMessage.value = "";
  disarmWake();
  try {
    const result = await requestDemoFeedbackStreaming(text, chatModel.value, (soFar) => {
      // Show the reply while it is written, unless a newer request replaced it.
      if (requestId === feedbackRequestId) {
        feedback.value = soFar;
      }
    });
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
      clearFeedbackElapsedTimer();
      const replyReady =
        Boolean(feedback.value.trim()) && !feedbackError.value;
      const canFollowUp =
        Boolean(opts.auto) &&
        nativeApp &&
        voiceMode.value === "wake" &&
        replyReady &&
        turnQueue.value.length === 0;
      const willAutoSpeak =
        replyReady &&
        autoSpeakEnabled.value &&
        currentSpeechEngine() !== null;
      if (canFollowUp) {
        transcript.value = [];
        draftText.value = "";
        partialText.value = "";
        turnSegmentCount = 0;
        turnComplete.value = false;
        autoFeedbackPending = false;
        validationMessage.value = "";
        // Speak first, then open the full follow-up window so TTS does not
        // burn the Rust idle timeout before the clinician can reply.
        if (willAutoSpeak) {
          pendingFollowUpAfterSpeak = true;
          speakFeedback(feedback.value, { auto: true });
        } else {
          pendingFollowUpAfterSpeak = false;
          await beginFollowUpListening();
        }
      } else if (turnQueue.value.length === 0) {
        pendingFollowUpAfterSpeak = false;
        armWakeIfReady();
        if (willAutoSpeak) {
          speakFeedback(feedback.value, { auto: true });
        }
      } else if (willAutoSpeak) {
        pendingFollowUpAfterSpeak = false;
        speakFeedback(feedback.value, { auto: true });
      } else if (turnQueue.value.length > 0) {
        processQueuedTurnIfAny();
      }
    }
  }
}

function setAutoSpeakEnabled(enabled: boolean) {
  autoSpeakEnabled.value = enabled;
  persistAutoSpeak(enabled);
  if (!enabled) {
    stopSpeaking({ resumeWake: true });
  }
}

function setBargeInEnabled(enabled: boolean) {
  bargeInEnabled.value = enabled;
  try {
    localStorage.setItem(BARGE_IN_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

function setSpeechLanguage(lang: SpeechLanguage) {
  speechLanguage.value = lang;
  persistSpeechLanguage(lang);
  syncSpeechInputPreferences();
  alignVoicesWithSpeechLanguage();
}

/** Never read a Chinese reply with an English voice, or the other way round. */
function alignVoicesWithSpeechLanguage() {
  const sparkVoice = pickSparkVoice(
    sparkVoices.value,
    speechLanguage.value,
    speechOutputVoice.value,
  );
  if (sparkVoice && sparkVoice !== speechOutputVoice.value) {
    setSpeechOutputVoice(sparkVoice);
  }
  if (systemSpeechVoice.value) {
    const pinned = window.speechSynthesis
      ?.getVoices()
      .find((voice) => voice.voiceURI === systemSpeechVoice.value);
    if (!systemVoiceMatchesLanguage(pinned?.lang, speechLanguage.value)) {
      setSystemSpeechVoice("");
    }
  }
}

function setChatModel(model: ChatModel) {
  chatModel.value = model;
  persistChatModel(model);
}

function setSpeechInputModel(model: SpeechInputModel) {
  speechInputModel.value = model;
  persistSpeechInputModel(model);
  syncSpeechInputPreferences();
}

function syncSpeechInputPreferences() {
  if (!nativeApp) {
    return;
  }
  void setSpeechInputPreferences(
    speechInputModel.value,
    speechLanguage.value,
  ).catch(() => {
    feedbackError.value = t("errors.speechPreferencesFailed");
  });
}

function setSpeechOutputEngine(engine: SpeechOutputEngine) {
  speechOutputEngine.value = engine;
  persistSpeechOutputEngine(engine);
}

function setSpeechOutputVoice(voice: string) {
  speechOutputVoice.value = voice;
  persistSpeechOutputVoice(voice);
}

function setSystemSpeechVoice(voice: string) {
  systemSpeechVoice.value = voice;
  persistSystemSpeechVoice(voice);
}

function refreshSystemVoices() {
  if (!("speechSynthesis" in window)) {
    systemVoices.value = [];
    return;
  }
  systemVoices.value = window.speechSynthesis
    .getVoices()
    .map((voice) => ({ id: voice.voiceURI, label: `${voice.name} (${voice.lang})` }));
}

function speakFeedback(
  text: string,
  opts: { auto?: boolean; closerAck?: boolean } = {},
) {
  const trimmed = text.trim();
  if (!trimmed) {
    return;
  }
  cancelSparkSpeechPlayback();
  assistantSpeaking.value = false;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (currentSpeechEngine() === "kokoro-spark") {
    void speakSparkFeedback(trimmed, opts);
    return;
  }
  sparkSpeechPreparing.value = false;
  if (currentSpeechEngine() !== "system") {
    if (!opts.auto) {
      feedbackError.value = t("errors.speakUnavailable");
    }
    return;
  }
  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.lang = speechLanguageToBcp47(speechLanguage.value);
  const installed = window.speechSynthesis.getVoices();
  // A pinned voice wins; otherwise the best natural voice for the language.
  utterance.voice =
    installed.find((voice) => voice.voiceURI === systemSpeechVoice.value) ??
    pickSystemVoice(installed, speechLanguage.value);
  utterance.onstart = handleSpeechStart;
  utterance.onend = () => handleSpeechEnd(opts);
  utterance.onerror = () =>
    handleSpeechFailure(opts, t("errors.speakFailed"), false);
  window.speechSynthesis.speak(utterance);
}

function handleSpeechStart() {
  sparkSpeechPreparing.value = false;
  assistantSpeaking.value = true;
  clearSilenceTimer();
  clearFollowUpCheckInTimer();
  if (!followUpListening.value) {
    disarmWake();
  }
}

function handleSpeechEnd(opts: { auto?: boolean; closerAck?: boolean }) {
  assistantSpeaking.value = false;
  if (opts.closerAck) {
    pendingFollowUpAfterSpeak = false;
    armWakeIfReady();
    return;
  }
  if (turnQueue.value.length > 0) {
    pendingFollowUpAfterSpeak = false;
    processQueuedTurnIfAny();
    return;
  }
  if (pendingFollowUpAfterSpeak) {
    pendingFollowUpAfterSpeak = false;
    void beginFollowUpListening();
    return;
  }
  if (followUpListening.value) {
    scheduleFollowUpCheckIn();
    return;
  }
  if (state.value === "idle") {
    armWakeIfReady();
  }
}

function handleSpeechFailure(
  opts: { auto?: boolean; closerAck?: boolean },
  message: string,
  showForAutomatic: boolean,
) {
  assistantSpeaking.value = false;
  sparkSpeechPreparing.value = false;
  if (showForAutomatic || !opts.auto) {
    feedbackError.value = message;
  }
  if (pendingFollowUpAfterSpeak) {
    pendingFollowUpAfterSpeak = false;
    void beginFollowUpListening();
    return;
  }
  if (!followUpListening.value && state.value === "idle") {
    armWakeIfReady();
  }
}

async function speakSparkFeedback(
  text: string,
  opts: { auto?: boolean; closerAck?: boolean },
) {
  cancelSparkSpeechPlayback();
  const requestId = sparkSpeechRequestId;
  sparkSpeechPreparing.value = true;
  clearSilenceTimer();
  clearFollowUpCheckInTimer();
  if (!followUpListening.value) {
    disarmWake();
  }
  try {
    const bytes = await synthesizeSparkSpeech(text, speechOutputVoice.value);
    if (requestId !== sparkSpeechRequestId) {
      return;
    }
    const audioBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(audioBuffer).set(bytes);
    const objectUrl = URL.createObjectURL(
      new Blob([audioBuffer], { type: "audio/wav" }),
    );
    sparkSpeechObjectUrl = objectUrl;
    const audio = new Audio(objectUrl);
    sparkSpeechAudio = audio;
    let settled = false;
    const release = () => {
      if (sparkSpeechAudio === audio) {
        sparkSpeechAudio = null;
      }
      if (sparkSpeechObjectUrl === objectUrl) {
        URL.revokeObjectURL(objectUrl);
        sparkSpeechObjectUrl = null;
      }
    };
    const fail = () => {
      if (settled || requestId !== sparkSpeechRequestId) {
        return;
      }
      settled = true;
      release();
      handleSpeechFailure(opts, t("errors.sparkSpeechFailed"), true);
    };
    audio.onplay = handleSpeechStart;
    audio.onended = () => {
      if (settled || requestId !== sparkSpeechRequestId) {
        return;
      }
      settled = true;
      release();
      handleSpeechEnd(opts);
    };
    audio.onerror = fail;
    await audio.play();
  } catch {
    if (requestId === sparkSpeechRequestId) {
      cancelSparkSpeechPlayback();
      handleSpeechFailure(opts, t("errors.sparkSpeechFailed"), true);
    }
  }
}

function cancelSparkSpeechPlayback() {
  sparkSpeechRequestId += 1;
  const audio = sparkSpeechAudio;
  sparkSpeechAudio = null;
  if (audio) {
    audio.onplay = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.currentTime = 0;
  }
  if (sparkSpeechObjectUrl) {
    URL.revokeObjectURL(sparkSpeechObjectUrl);
    sparkSpeechObjectUrl = null;
  }
}

function stopSpeaking(opts: { resumeWake?: boolean } = {}) {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  cancelSparkSpeechPlayback();
  sparkSpeechPreparing.value = false;
  const wasSpeaking = assistantSpeaking.value;
  assistantSpeaking.value = false;
  // Stopping a deferred auto-speak reply should still open follow-up capture.
  if (pendingFollowUpAfterSpeak) {
    pendingFollowUpAfterSpeak = false;
    void beginFollowUpListening();
    return;
  }
  if (
    wasSpeaking &&
    opts.resumeWake !== false &&
    !followUpListening.value &&
    state.value === "idle"
  ) {
    armWakeIfReady();
  }
}
</script>

<template>
  <KioskFlow v-if="kioskMode" />
  <div v-else class="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-900">
    <TopBar
      :api-status="apiStatus"
      :connections="apiStatus === 'connected' ? connections : null"
      @check-connection="refreshApiStatus"
      @help="tourOpen = true"
    />

    <div class="flex min-h-0 min-w-0 flex-1">
    <SidebarNav
      :view="appView"
      :collapsed="sidebarCollapsed"
      :session-count="sessionCount"
      :waiting-count="waitingCount"
      @update:view="appView = $event"
      @update:collapsed="setSidebarCollapsed"
      @open-kiosk="switchSurfaceMode('kiosk')"
    />
    <div
      v-if="appView === 'sessions'"
      class="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4 lg:p-6"
    >
      <SessionsView :turns="conversationHistory" :loading="!historyLoaded" />
    </div>
    <div
      v-else-if="appView === 'incoming'"
      class="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4 lg:p-6"
    >
      <IncomingPatientsView
        :visits="visitQueue.visits.value"
        :state="visitQueue.state.value"
        @status="(id, status) => void visitQueue.changeStatus(id, status).catch(() => visitQueue.refresh())"
        @retry="visitQueue.refresh"
      />
    </div>
    <div
      v-else-if="appView === 'connections'"
      class="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4 lg:p-6"
    >
      <ConnectionsView />
    </div>
    <div
      v-else-if="appView === 'sources'"
      class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-4 lg:p-6"
      data-testid="sources-view"
    >
      <EvidenceSourcesPanel />
    </div>
    <div
      v-else-if="appView === 'help'"
      class="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4 lg:p-6"
    >
      <HelpView @replay-tour="tourOpen = true" />
    </div>
    <main
      v-show="appView === 'conversation'"
      class="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-1.5 overflow-hidden px-3 py-1.5 sm:gap-2.5 sm:px-5 sm:py-2.5 lg:gap-3 lg:px-6 lg:py-3 short:gap-1 short:py-1"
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
        @restart-now="restartDesktopForUpdate"
        @restart-later="deferDesktopUpdateRestart"
      />

      <BusyStatusStrip
        :status="agentStatus"
        :label="agentStatusLabelText"
        :queue-notice="queueNotice"
      />

      <SparkStatusNotice
        v-if="apiStatus === 'connected'"
        :chat-model="chatModel"
        :status="modelStatus"
        :checking="modelStatusChecking"
        @check-again="refreshChatModelStatus"
        @use-model="setChatModel"
      />

      <FeedbackErrorNotice
        v-if="feedbackError"
        :message="feedbackError"
        :can-retry="!feedbackLoading && Boolean(draftText.trim())"
        @retry="requestFeedback()"
        @dismiss="feedbackError = ''"
      />

      <!--
        Wide (≥1024): conversation | voice controls side-by-side.
        Narrow: single column — transcript first, then Talk / guide.
      -->
      <div
        class="grid min-h-0 min-w-0 flex-1 gap-2 sm:gap-3 max-lg:auto-rows-min max-lg:grid-cols-1 max-lg:overflow-y-auto max-lg:overscroll-contain lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] lg:grid-rows-none lg:overflow-hidden xl:grid-cols-[minmax(0,1.95fr)_minmax(16rem,22rem)]"
        data-testid="app-layout"
      >
        <TranscriptPanel
          class="min-h-[16rem] min-w-0 overflow-hidden max-lg:min-h-[20rem] lg:min-h-0"
          :entries="transcript"
          :history="conversationHistory"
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
          :auto-speak-enabled="autoSpeakEnabled"
          :input-locked="inputLocked"
          :wake-phrase="wakePhrase"
          :partial-text="partialText"
          :voice-mode="voiceMode"
          :follow-up-listening="followUpListening"
          @update:draft-text="draftText = $event"
          @clear-transcript="clearTranscript"
          @clear-history="clearPersistedHistory"
          @speak="speakFeedback"
          @stop-speaking="stopSpeaking"
          @update:auto-speak-enabled="setAutoSpeakEnabled"
          @send-turn="requestFeedback()"
        >
          <template #camera>
            <CameraPanel
              ref="cameraPanelRef"
              variant="circle"
              :auto-start="true"
              @diagnostics="handleCameraDiagnostics"
              @captured="picture.onCaptured"
            />
          </template>
          <template v-if="picture.dataUrl.value" #attachment>
            <CapturedPicturePanel
              :data-url="picture.dataUrl.value"
              :stage="picture.stage.value"
              :vision-status="picture.visionStatus.value"
              :asking="picture.asking.value"
              :answer="picture.answer.value"
              :answer-model="picture.answerModel.value"
              :error="picture.error.value"
              @use="picture.usePicture"
              @retake="picture.removePicture"
              @remove="picture.removePicture"
              @ask="picture.ask"
            />
          </template>
        </TranscriptPanel>

        <aside
          class="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain sm:gap-3 lg:min-h-0 lg:overflow-y-auto short:gap-1.5"
          :aria-label="t('app.controlsAria')"
          data-testid="right-rail"
        >
          <ModelPicker
            class="shrink-0"
            :chat-model="chatModel"
            :model-status="modelStatus"
            @update:chat-model="setChatModel"
          />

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
              :native-app="nativeApp"
              :mic-level="micLevel"
              :speech-active="speechActive"
              :wake-engine="wakeEngine"
              :wake-state="wakeEngineState"
              :diagnostics="diagnosticsSnapshot"
              :voice-mode="voiceMode"
              :heard-hint="heardHint"
              :follow-up-listening="followUpListening"
              @install="installModel"
              @download="downloadModel"
              @cancel-download="cancelModelDownload"
              @start="startListening()"
              @stop="stopListening"
              @retry-wake="retryWakeEngine"
              @open-settings="openDevicePrivacySettings"
              @refresh-diagnostics="refreshDiagnostics"
              @retry-camera="retryCameraPreview"
            />
          </div>

          <CaseIntakePanel class="shrink-0" @case-ready="handleCaseReady" />
          <ClinicalToolsPanel class="shrink-0" :case-image="caseImage" />

          <AdvancedSettingsSheet
            class="shrink-0"
            :auto-speak-enabled="autoSpeakEnabled"
            :barge-in-enabled="bargeInEnabled"
            :speech-language="speechLanguage"
            :speech-input-model="speechInputModel"
            :speech-output-engine="speechOutputEngine"
            :active-speech-engine="currentSpeechEngine()"
            :speech-output-voice="speechOutputVoice"
            :system-speech-voice="systemSpeechVoice"
            :system-voices="systemVoices"
            :spark-voices="sparkVoices"
            :spark-whisper-available="sparkWhisperAvailable"
            :spark-kokoro-available="sparkKokoroAvailable"
            :native-app="nativeApp"
            @update:auto-speak-enabled="setAutoSpeakEnabled"
            @update:barge-in-enabled="setBargeInEnabled"
            @update:speech-language="setSpeechLanguage"
            @update:speech-input-model="setSpeechInputModel"
            @update:speech-output-engine="setSpeechOutputEngine"
            @update:speech-output-voice="setSpeechOutputVoice"
            @update:system-speech-voice="setSystemSpeechVoice"
          />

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
    <AppTour :open="tourOpen" @close="closeTour" />
  </div>
</template>

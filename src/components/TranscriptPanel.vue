<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import EvidenceSourcesPanel from "./EvidenceSourcesPanel.vue";
import type { ConversationTurn } from "../services/conversationTurns";
import type { AgentUiStatus } from "../types/agentStatus";
import type { TranscriptEntry, VoiceMode, VoiceSessionState } from "../types/voice";

const props = withDefaults(
  defineProps<{
    entries: TranscriptEntry[];
    /** Completed prior turns kept visible while a new turn is in progress. */
    history?: ConversationTurn[];
    state: VoiceSessionState;
    agentStatus?: AgentUiStatus;
    agentStatusLabel?: string;
    draftText?: string;
    validationMessage?: string;
    feedback?: string;
    feedbackModel?: string;
    feedbackLoading?: boolean;
    feedbackMatchesTranscript?: boolean;
    assistantSpeaking?: boolean;
    autoSpeakEnabled?: boolean;
    inputLocked?: boolean;
    wakePhrase?: string;
    /** Interim text for the chunk currently being spoken (not yet final). */
    partialText?: string;
    voiceMode?: VoiceMode;
    followUpListening?: boolean;
  }>(),
  {
    history: () => [],
    agentStatus: "ready",
    agentStatusLabel: "",
    draftText: "",
    validationMessage: "",
    feedback: "",
    feedbackModel: "",
    feedbackLoading: false,
    feedbackMatchesTranscript: true,
    assistantSpeaking: false,
    autoSpeakEnabled: true,
    inputLocked: false,
    wakePhrase: "Hey Acuract",
    partialText: "",
    voiceMode: "wake",
    followUpListening: false,
  },
);

const { t } = useI18n();
const transcriptLog = ref<HTMLDivElement | null>(null);

watch(
  () => props.feedback,
  async (feedback) => {
    if (!feedback) {
      return;
    }
    await nextTick();
    scrollLogToEnd();
  },
);

/** Follow new text only while the reader is at the bottom of the log. */
const followLatest = ref(true);
const FOLLOW_SLACK_PX = 48;

function onLogScroll() {
  const log = transcriptLog.value;
  if (log) {
    followLatest.value =
      log.scrollHeight - log.scrollTop - log.clientHeight <= FOLLOW_SLACK_PX;
  }
}

function scrollLogToEnd(force = false) {
  if (transcriptLog.value && (force || followLatest.value)) {
    transcriptLog.value.scrollTop = transcriptLog.value.scrollHeight;
    followLatest.value = true;
  }
}

// Keep the newest words in view while the user is still talking.
watch(
  () => [props.partialText, props.entries.length] as const,
  async () => {
    await nextTick();
    scrollLogToEnd();
  },
);

const emit = defineEmits<{
  "update:draftText": [value: string];
  "update:autoSpeakEnabled": [value: boolean];
  clearTranscript: [];
  clearHistory: [];
  speak: [text: string];
  stopSpeaking: [];
  sendTurn: [];
}>();

const canSendDraft = computed(
  () => Boolean(props.draftText.trim()) && !props.assistantSpeaking,
);

function formatTurnTime(createdAt?: number): string {
  if (!createdAt || !Number.isFinite(createdAt)) {
    return "";
  }
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(createdAt));
  } catch {
    return "";
  }
}

const speechAvailable =
  typeof window !== "undefined" &&
  "speechSynthesis" in window &&
  typeof SpeechSynthesisUtterance !== "undefined";

const reviewEnabled = computed(
  () =>
    !props.inputLocked &&
    props.state !== "listening" &&
    props.state !== "requesting" &&
    props.state !== "transcribing",
);

const statusTone = computed(() => {
  switch (props.agentStatus) {
    case "listening":
      return "border-rose-200 bg-rose-50 text-rose-800";
    case "processing_speech":
    case "figuring_out":
    case "researching":
      return "border-cyan-200 bg-cyan-50 text-cyan-900";
    case "responding":
      return "border-emerald-200 bg-emerald-50 text-emerald-900";
    case "unavailable":
      return "border-amber-200 bg-amber-50 text-amber-950";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700";
  }
});
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3.5 lg:p-4 short:p-2"
    aria-labelledby="transcript-title"
    data-testid="transcript-panel"
  >
    <div class="mb-1.5 flex shrink-0 items-center justify-between gap-2 short:mb-1 sm:mb-2">
      <h2
        id="transcript-title"
        class="m-0 min-w-0 truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg"
      >
        {{ t("transcript.title") }}
      </h2>
      <span
        class="max-w-[40%] shrink-0 truncate rounded-md border px-2 py-0.5 text-[0.68rem] font-semibold sm:max-w-[14rem]"
        :class="statusTone"
        role="status"
        aria-live="polite"
        data-testid="transcript-agent-status"
      >
        {{ agentStatusLabel || t("agent.sayWake", { phrase: wakePhrase }) }}
      </span>
    </div>

    <div class="mb-1.5 flex shrink-0 justify-center short:mb-1 sm:mb-2">
      <slot name="camera" />
    </div>

    <div class="grid min-h-0 min-w-0 flex-1 gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(13rem,0.85fr)]">
      <div
        ref="transcriptLog"
        class="flex min-h-0 min-w-0 flex-col space-y-2.5 overflow-y-auto overscroll-contain rounded-lg border border-slate-100 bg-slate-50/80 p-2.5 sm:min-h-[8rem] sm:p-3.5 lg:h-full lg:min-h-[12rem] lg:p-4 short:min-h-0 short:p-2"
        role="log"
      @scroll.passive="onLogScroll"
      aria-live="polite"
      aria-relevant="additions text"
      :aria-label="t('transcript.logAria')"
      data-testid="transcript-log"
    >
      <p
        v-if="
          history.length === 0 &&
          entries.length === 0 &&
          !$slots.attachment &&
          !draftText &&
          !partialText &&
          !feedback &&
          agentStatus !== 'listening'
        "
        class="m-0 my-auto self-center py-6 text-center text-base font-medium leading-7 text-slate-500 sm:max-w-md sm:text-lg"
        data-testid="transcript-empty"
      >
        {{
          followUpListening
            ? t("voice.stateFollowUp")
            : voiceMode === "direct"
              ? t("transcript.emptyDirect")
              : t("transcript.empty", { phrase: wakePhrase })
        }}
      </p>
      <div
        v-if="history.length > 0"
        class="space-y-2.5"
        :aria-label="t('transcript.historyAria')"
        data-testid="transcript-history"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 text-[0.65rem] font-semibold uppercase tracking-wide text-slate-500">
            {{ t("transcript.historyLocalNote") }}
          </p>
          <button
            class="min-h-8 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[0.65rem] font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            data-testid="clear-history"
            :disabled="inputLocked"
            @click="emit('clearHistory')"
          >
            {{ t("transcript.clearHistory") }}
          </button>
        </div>
        <template v-for="turn in history" :key="turn.id">
          <article class="rounded-lg border border-cyan-100 bg-white px-3 py-2.5 shadow-sm sm:px-3.5">
            <p class="mb-0.5 flex flex-wrap items-baseline justify-between gap-2 text-xs font-bold text-cyan-900">
              <span>{{ t("transcript.you") }}</span>
              <span
                v-if="formatTurnTime(turn.createdAt)"
                class="font-medium text-slate-500"
              >{{ formatTurnTime(turn.createdAt) }}</span>
            </p>
            <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
              {{ turn.userText }}
            </p>
          </article>
          <article
            class="rounded-lg border border-cyan-200 bg-cyan-50/80 px-3 py-2.5 shadow-sm sm:px-3.5"
            :aria-label="t('transcript.assistantAria')"
          >
            <p class="mb-1.5 text-xs font-bold text-cyan-950">
              AskOrAct · {{ turn.model || t("transcript.assistantFallback") }}
              <span v-if="turn.mode" class="ml-1 font-medium text-cyan-800/80">· {{ turn.mode }}</span>
            </p>
            <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
              {{ turn.feedback }}
            </p>
          </article>
        </template>
      </div>
      <slot name="attachment" />
      <button
        v-if="!followLatest"
        type="button"
        class="sticky bottom-1 z-10 order-last min-h-9 self-center rounded-full bg-cyan-900 px-3.5 text-xs font-bold text-white shadow-md hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="jump-to-latest"
        @click="scrollLogToEnd(true)"
      >
        {{ t("transcript.jumpToLatest") }} ↓
      </button>
      <article
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border border-cyan-100 bg-white px-3 py-2.5 shadow-sm sm:px-3.5"
      >
        <p class="mb-0.5 text-xs font-bold text-cyan-900">{{ t("transcript.you") }}</p>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
          {{ entry.text }}
        </p>
      </article>
      <article
        v-if="partialText"
        class="rounded-lg border border-dashed border-rose-200 bg-white/80 px-3 py-2.5 sm:px-3.5"
        data-testid="transcript-partial"
      >
        <p class="mb-0.5 flex items-center gap-1.5 text-xs font-bold text-cyan-900">
          {{ t("transcript.you") }}
          <span class="rounded bg-rose-50 px-1.5 py-px text-[0.62rem] font-semibold uppercase tracking-wide text-rose-700">
            {{ t("transcript.liveTag") }}
          </span>
        </p>
        <p class="m-0 whitespace-pre-wrap break-words text-base italic leading-7 text-slate-600 sm:text-lg">
          {{ partialText }}
        </p>
      </article>
      <div
        v-if="agentStatus === 'listening'"
        class="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-rose-100 bg-rose-50/70 px-2.5 py-1.5 text-xs text-rose-800"
        :class="entries.length === 0 && !partialText ? 'my-auto self-center sm:max-w-md sm:flex-col sm:py-5 sm:text-center sm:text-base' : ''"
        data-testid="listening-banner"
      >
        <span class="inline-flex items-center gap-1.5 font-bold">
          <span class="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span class="absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-60 motion-safe:animate-ping"></span>
            <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600"></span>
          </span>
          {{ t("agent.listening") }}
        </span>
        <span class="font-medium">
          {{ entries.length === 0 && !partialText ? t("transcript.speakNow") : t("transcript.listeningHint") }}
        </span>
      </div>
      <p
        v-else-if="agentStatus === 'processing_speech'"
        class="m-0 text-xs font-medium text-cyan-800"
      >
        {{ t("transcript.processingSpeech") }}
      </p>
      <p
        v-if="feedbackLoading"
        class="m-0 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2.5 text-sm font-medium leading-6 text-cyan-950"
        role="status"
        aria-live="polite"
      >
        {{ t("transcript.thinkingLocked") }}
      </p>
      <article
        v-if="feedback"
        class="rounded-lg border border-cyan-200 bg-cyan-50/80 px-3 py-2.5 shadow-sm sm:px-3.5"
        :aria-label="t('transcript.assistantAria')"
      >
        <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 text-xs font-bold text-cyan-950">
            AskOrAct · {{ feedbackModel || t("transcript.assistantFallback") }}
            <span
              v-if="assistantSpeaking"
              class="ml-1 font-semibold text-cyan-800"
              data-testid="speaking-status"
            >{{ t("transcript.speaking") }}</span>
          </p>
          <div
            v-if="speechAvailable"
            class="flex flex-wrap items-center gap-1.5"
          >
            <button
              class="min-h-8 rounded-md border px-2.5 py-1 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              :class="
                autoSpeakEnabled
                  ? 'border-cyan-700 bg-cyan-100 text-cyan-950'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              "
              type="button"
              data-testid="auto-speak-toggle"
              :aria-pressed="autoSpeakEnabled"
              :title="t('transcript.autoSpeakHint')"
              @click="emit('update:autoSpeakEnabled', !autoSpeakEnabled)"
            >
              {{
                autoSpeakEnabled
                  ? t("transcript.autoSpeakOn")
                  : t("transcript.autoSpeakOff")
              }}
            </button>
            <button
              class="min-h-8 rounded-md border border-cyan-800 px-3 py-1 text-xs font-bold text-cyan-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              type="button"
              data-testid="speak-feedback"
              @click="assistantSpeaking ? emit('stopSpeaking') : emit('speak', feedback)"
            >
              {{
                assistantSpeaking
                  ? t("transcript.stopSpeaking")
                  : autoSpeakEnabled
                    ? t("transcript.replay")
                    : t("transcript.speak")
              }}
            </button>
          </div>
        </div>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
          {{ feedback }}
        </p>
        <p
          v-if="!feedbackMatchesTranscript"
          class="mb-0 mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950"
          role="status"
        >
          {{ t("transcript.staleResponse") }}
        </p>
      </article>
      </div>
      <EvidenceSourcesPanel class="hidden min-h-0 lg:flex" />
    </div>

    <div
      class="mt-1.5 shrink-0 rounded-lg border border-slate-200 bg-white p-2 short:mt-1 short:p-1.5 sm:mt-2 sm:p-2.5"
      aria-labelledby="draft-title"
    >
      <div class="mb-1 flex flex-wrap items-center justify-between gap-2 short:mb-0.5 sm:mb-1.5">
        <h3 id="draft-title" class="m-0 text-xs font-bold text-slate-900">
          {{ t("transcript.draftTitle") }}
        </h3>
        <span v-if="inputLocked" class="text-[0.65rem] font-semibold text-amber-800">
          {{ t("transcript.lockedBusy") }}
        </span>
      </div>
      <label class="sr-only" for="transcript-draft">{{ t("transcript.draftLabel") }}</label>
      <textarea
        id="transcript-draft"
        class="min-h-[2.75rem] w-full min-w-0 resize-y rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-sm leading-6 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 short:min-h-[2.25rem] sm:min-h-[3.25rem]"
        :value="draftText"
        :disabled="!reviewEnabled"
        rows="2"
        :placeholder="t('transcript.draftPlaceholder')"
        @input="emit('update:draftText', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
      <p v-if="validationMessage" class="mb-0 mt-1.5 rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800" role="alert">
        {{ validationMessage }}
      </p>
      <div class="mt-1.5 flex flex-wrap gap-2">
        <button
          class="min-h-9 rounded-lg bg-cyan-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          type="button"
          data-testid="send-turn"
          :aria-label="t('transcript.sendTurnAria')"
          :disabled="!canSendDraft || (!reviewEnabled && !feedbackLoading)"
          @click="emit('sendTurn')"
        >
          {{ feedbackLoading ? t("feedback.sendNext") : t("transcript.sendTurn") }}
        </button>
        <button
          class="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          :disabled="!reviewEnabled || (entries.length === 0 && !draftText)"
          @click="emit('clearTranscript')"
        >
          {{ t("transcript.clearTurn") }}
        </button>
      </div>
    </div>
  </section>
</template>

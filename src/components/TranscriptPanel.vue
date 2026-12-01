<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { AgentUiStatus } from "../types/agentStatus";
import type { TranscriptEntry, VoiceSessionState } from "../types/voice";

const props = withDefaults(
  defineProps<{
    entries: TranscriptEntry[];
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
    inputLocked?: boolean;
    wakePhrase?: string;
  }>(),
  {
    agentStatus: "ready",
    agentStatusLabel: "Say Hey AskOrAct",
    draftText: "",
    validationMessage: "",
    feedback: "",
    feedbackModel: "",
    feedbackLoading: false,
    feedbackMatchesTranscript: true,
    assistantSpeaking: false,
    inputLocked: false,
    wakePhrase: "Hey AskOrAct",
  },
);

const transcriptLog = ref<HTMLDivElement | null>(null);

watch(
  () => props.feedback,
  async (feedback) => {
    if (!feedback) {
      return;
    }
    await nextTick();
    if (transcriptLog.value) {
      transcriptLog.value.scrollTop = transcriptLog.value.scrollHeight;
    }
  },
);

const emit = defineEmits<{
  "update:draftText": [value: string];
  clearTranscript: [];
  speak: [text: string];
  stopSpeaking: [];
}>();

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
    case "thinking":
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
    class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
    aria-labelledby="transcript-title"
  >
    <div class="mb-2 flex shrink-0 items-center justify-between gap-2">
      <h2 id="transcript-title" class="m-0 text-base font-bold tracking-tight text-slate-900 sm:text-lg">
        Live transcript
      </h2>
      <span
        class="max-w-[14rem] truncate rounded-md border px-2 py-0.5 text-[0.68rem] font-semibold"
        :class="statusTone"
        role="status"
        aria-live="polite"
        data-testid="transcript-agent-status"
      >
        {{ agentStatusLabel }}
      </span>
    </div>

    <div class="mb-2 flex shrink-0 justify-center">
      <slot name="camera" />
    </div>

    <div
      ref="transcriptLog"
      class="flex min-h-[12rem] flex-1 flex-col space-y-2.5 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/80 p-3 sm:min-h-[16rem] sm:p-4"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      aria-label="Conversation transcript"
    >
      <p
        v-if="entries.length === 0 && !draftText"
        class="m-0 my-auto self-center py-6 text-center text-base font-medium leading-7 text-slate-500 sm:max-w-md sm:text-lg"
      >
        Say “{{ wakePhrase }}”, then speak your turn.
      </p>
      <article
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border border-cyan-100 bg-white px-3 py-2.5 shadow-sm sm:px-3.5"
      >
        <p class="mb-0.5 text-xs font-bold text-cyan-900">You</p>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
          {{ entry.text }}
        </p>
      </article>
      <p
        v-if="agentStatus === 'listening'"
        class="m-0 flex items-center gap-2 text-xs font-medium text-rose-700"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-rose-600" aria-hidden="true"></span>
        Listening… pause briefly or select End turn when finished.
      </p>
      <p
        v-else-if="agentStatus === 'thinking' && state === 'transcribing'"
        class="m-0 text-xs font-medium text-cyan-800"
      >
        Processing speech…
      </p>
      <p
        v-if="feedbackLoading"
        class="m-0 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2.5 text-sm font-medium leading-6 text-cyan-950"
        role="status"
        aria-live="polite"
      >
        Thinking — input is locked until the response arrives.
      </p>
      <article
        v-if="feedback"
        class="rounded-lg border border-cyan-200 bg-cyan-50/80 px-3 py-2.5 shadow-sm sm:px-3.5"
        aria-label="Assistant response"
      >
        <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 text-xs font-bold text-cyan-950">
            AskOrAct · {{ feedbackModel || "assistant" }}
          </p>
          <button
            v-if="speechAvailable"
            class="min-h-8 rounded-md border border-cyan-800 px-3 py-1 text-xs font-bold text-cyan-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            type="button"
            @click="assistantSpeaking ? emit('stopSpeaking') : emit('speak', feedback)"
          >
            {{ assistantSpeaking ? "Stop speaking" : "Speak response" }}
          </button>
        </div>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-800 sm:text-lg">
          {{ feedback }}
        </p>
        <p
          v-if="!feedbackMatchesTranscript"
          class="mb-0 mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950"
          role="status"
        >
          This response is based on an earlier turn. Retry if you want an updated reply.
        </p>
      </article>
    </div>

    <div
      class="mt-2 shrink-0 rounded-lg border border-slate-200 bg-white p-2.5"
      aria-labelledby="draft-title"
    >
      <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 id="draft-title" class="m-0 text-xs font-bold text-slate-900">
          Transcript draft
        </h3>
        <span v-if="inputLocked" class="text-[0.65rem] font-semibold text-amber-800">
          Locked while busy
        </span>
      </div>
      <label class="sr-only" for="transcript-draft">Editable transcript draft</label>
      <textarea
        id="transcript-draft"
        class="min-h-[3.5rem] w-full resize-y rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-sm leading-6 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        :value="draftText"
        :disabled="!reviewEnabled"
        rows="2"
        placeholder="Your turn appears here. Edit if needed, then Retry response."
        @input="emit('update:draftText', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
      <p v-if="validationMessage" class="mb-0 mt-1.5 rounded-md bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800" role="alert">
        {{ validationMessage }}
      </p>
      <div class="mt-1.5 flex flex-wrap gap-2">
        <button
          class="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          :disabled="!reviewEnabled || (entries.length === 0 && !draftText)"
          @click="emit('clearTranscript')"
        >
          Clear turn
        </button>
      </div>
    </div>
  </section>
</template>

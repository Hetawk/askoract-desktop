<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { TurnPhase } from "../types/interaction";
import type { TranscriptEntry, VoiceSessionState } from "../types/voice";

const props = withDefaults(
  defineProps<{
    entries: TranscriptEntry[];
    state: VoiceSessionState;
    turnPhase?: TurnPhase;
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
    turnPhase: "ready",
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
</script>

<template>
  <section
    class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    aria-labelledby="transcript-title"
  >
    <div class="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
      <div>
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          Conversation
        </p>
        <h2 id="transcript-title" class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          Live transcript
        </h2>
      </div>
      <span
        class="rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold"
        :class="
          state === 'listening'
            ? 'border-rose-200 bg-rose-50 text-rose-800'
            : turnPhase === 'awaiting_feedback' || feedbackLoading
              ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
              : turnPhase === 'feedback_ready' || assistantSpeaking
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-slate-50 text-slate-600'
        "
        role="status"
        aria-live="polite"
      >
        {{
          state === "listening"
            ? "Listening"
            : turnPhase === "processing"
              ? "Processing…"
              : turnPhase === "awaiting_feedback" || feedbackLoading
                ? "Thinking…"
                : turnPhase === "feedback_ready"
                  ? "Response ready"
                  : assistantSpeaking
                    ? "Speaking"
                    : "Ready"
        }}
      </span>
    </div>

    <div class="mb-4 flex shrink-0 justify-center">
      <slot name="camera" />
    </div>

    <div
      ref="transcriptLog"
      class="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/80 p-4 sm:p-6"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      aria-label="Conversation transcript"
    >
      <p
        v-if="entries.length === 0 && !draftText"
        class="m-0 my-auto self-center py-8 text-center text-lg font-medium leading-8 text-slate-500 sm:max-w-xl sm:text-xl"
      >
        Say “{{ wakePhrase }}”, speak your turn, then pause or End turn.
        AskOrAct responds automatically.
      </p>
      <article
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border border-cyan-100 bg-white px-3.5 py-3 shadow-sm sm:px-4"
      >
        <p class="mb-1 text-xs font-bold text-cyan-900">You</p>
        <p class="m-0 whitespace-pre-wrap break-words text-lg leading-8 text-slate-800 sm:text-xl">
          {{ entry.text }}
        </p>
      </article>
      <p
        v-if="state === 'listening'"
        class="m-0 flex items-center gap-2 text-xs font-medium text-rose-700"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-rose-600" aria-hidden="true"></span>
        Listening… pause briefly or select End turn when finished.
      </p>
      <p v-else-if="state === 'transcribing'" class="m-0 text-xs font-medium text-cyan-800">
        Processing speech…
      </p>
      <p
        v-if="feedbackLoading"
        class="m-0 rounded-lg border border-cyan-200 bg-cyan-50 px-3.5 py-3 text-sm font-medium leading-6 text-cyan-950"
        role="status"
        aria-live="polite"
      >
        Thinking — input is locked until the response arrives.
      </p>
      <article
        v-if="feedback"
        class="rounded-lg border border-cyan-200 bg-cyan-50/80 px-3.5 py-3 shadow-sm sm:px-4"
        aria-label="Assistant response"
      >
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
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
        <p class="m-0 whitespace-pre-wrap break-words text-lg leading-8 text-slate-800 sm:text-xl">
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
      class="mt-4 shrink-0 rounded-lg border border-slate-200 bg-white p-3"
      aria-labelledby="draft-title"
    >
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="draft-title" class="m-0 text-sm font-bold text-slate-900">
          Transcript draft
        </h3>
        <span v-if="inputLocked" class="text-[0.68rem] font-semibold text-amber-800">
          Locked while busy
        </span>
      </div>
      <label class="sr-only" for="transcript-draft">Editable transcript draft</label>
      <textarea
        id="transcript-draft"
        class="min-h-[4.5rem] w-full resize-y rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        :value="draftText"
        :disabled="!reviewEnabled"
        rows="3"
        placeholder="Your turn appears here. Edit if needed, then Retry response from the side panel."
        @input="emit('update:draftText', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
      <p v-if="validationMessage" class="mb-0 mt-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
        {{ validationMessage }}
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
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

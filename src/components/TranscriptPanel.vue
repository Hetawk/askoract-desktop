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
    draftConfirmed?: boolean;
    validationMessage?: string;
    feedback?: string;
    feedbackModel?: string;
    feedbackLoading?: boolean;
    feedbackMatchesTranscript?: boolean;
    assistantSpeaking?: boolean;
  }>(),
  {
    turnPhase: "ready",
    draftText: "",
    draftConfirmed: false,
    validationMessage: "",
    feedback: "",
    feedbackModel: "",
    feedbackLoading: false,
    feedbackMatchesTranscript: true,
    assistantSpeaking: false,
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
  confirmDraft: [];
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
    props.state !== "listening" &&
    props.state !== "requesting" &&
    props.state !== "transcribing",
);
</script>

<template>
  <section
    class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    aria-labelledby="transcript-title"
  >
    <div class="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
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
            : turnPhase === 'review'
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : assistantSpeaking || turnPhase === 'feedback_ready' || turnPhase === 'awaiting_feedback'
                ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
                : 'border-slate-200 bg-slate-50 text-slate-600'
        "
        role="status"
        aria-live="polite"
      >
        {{
          state === "listening"
            ? "Microphone on · stop to review"
            : turnPhase === "processing"
              ? "Processing turn…"
              : turnPhase === "review"
                ? "Review before feedback"
                : turnPhase === "awaiting_feedback"
                  ? "Feedback in progress"
                  : turnPhase === "feedback_ready"
                    ? "Feedback ready"
                    : assistantSpeaking
                      ? "Assistant speaking"
                      : "Session transcript"
        }}
      </span>
    </div>

    <div
      ref="transcriptLog"
      class="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto rounded-lg border border-slate-100 bg-slate-50/70 p-4 sm:p-6"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      aria-label="Conversation transcript"
    >
      <p v-if="entries.length === 0 && !draftText" class="m-0 my-auto self-center py-10 text-center text-xl font-medium leading-9 text-slate-500 sm:max-w-2xl sm:text-2xl">
        Start listening, speak a short synthetic demo turn, then stop so you can
        review the transcript before feedback.
      </p>
      <article
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border border-cyan-100 bg-white px-3.5 py-3 shadow-sm sm:px-4"
      >
        <p class="mb-1 text-xs font-bold text-cyan-900">You · on-device transcription</p>
        <p class="m-0 whitespace-pre-wrap break-words text-lg leading-8 text-slate-800 sm:text-xl">
          {{ entry.text }}
        </p>
      </article>
      <p
        v-if="state === 'listening'"
        class="m-0 flex items-center gap-2 text-xs font-medium text-rose-700"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-rose-600" aria-hidden="true"></span>
        Listening… select Stop listening · end turn when finished speaking.
      </p>
      <p v-else-if="state === 'transcribing'" class="m-0 text-xs font-medium text-cyan-800">
        Processing the last local audio chunk before review…
      </p>
      <p
        v-if="feedbackLoading"
        class="m-0 rounded-lg border border-cyan-200 bg-cyan-50 px-3.5 py-3 text-sm font-medium leading-6 text-cyan-950"
        role="status"
        aria-live="polite"
      >
        Generating feedback for the transcript you submitted. You can continue without repeating it.
      </p>
      <article
        v-if="feedback"
        class="rounded-lg border border-cyan-200 bg-cyan-50/80 px-3.5 py-3 shadow-sm sm:px-4"
        aria-label="Assistant response"
      >
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p class="m-0 text-xs font-bold text-cyan-950">
            AskOrAct demo · Simulated · {{ feedbackModel || "Qwen" }}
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
          This response is based on an earlier transcript. New words arrived after that request started; you do not need to re-record. Request feedback again only if you want an updated response.
        </p>
        <p class="mb-0 mt-2 text-xs leading-5 text-slate-600">
          Demo feedback only—not medical advice, a care decision, or an executed action.
        </p>
      </article>
    </div>

    <div
      class="mt-3 shrink-0 rounded-lg border border-slate-200 bg-white p-3"
      aria-labelledby="draft-title"
    >
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="draft-title" class="m-0 text-sm font-bold text-slate-900">
          Review draft before feedback
        </h3>
        <span
          class="text-[0.68rem] font-semibold"
          :class="draftConfirmed ? 'text-emerald-800' : 'text-amber-800'"
        >
          {{ draftConfirmed ? "Reviewed" : "Needs review" }}
        </span>
      </div>
      <label class="sr-only" for="transcript-draft">Editable transcript draft</label>
      <textarea
        id="transcript-draft"
        class="min-h-[5.5rem] w-full resize-y rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        :value="draftText"
        :disabled="!reviewEnabled || feedbackLoading"
        rows="3"
        placeholder="Stop listening, then edit the synthetic transcript here before requesting feedback."
        @input="emit('update:draftText', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
      <p v-if="validationMessage" class="mb-0 mt-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
        {{ validationMessage }}
      </p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          class="min-h-10 flex-1 rounded-lg bg-cyan-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          type="button"
          :disabled="!reviewEnabled || feedbackLoading || !draftText.trim()"
          @click="emit('confirmDraft')"
        >
          Confirm draft for feedback
        </button>
        <button
          class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          :disabled="!reviewEnabled || feedbackLoading || (entries.length === 0 && !draftText)"
          @click="emit('clearTranscript')"
        >
          Clear turn
        </button>
      </div>
    </div>

    <p class="mb-0 mt-2 shrink-0 text-xs leading-5 text-slate-500">
      Audio is processed locally and not saved. Confirm the draft before any Qwen demo request.
    </p>
  </section>
</template>

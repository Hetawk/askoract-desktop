<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { TurnPhase } from "../types/interaction";

const props = withDefaults(
  defineProps<{
    transcript: string;
    loading: boolean;
    errorMessage: string;
    apiStatus: "checking" | "connected" | "disconnected";
    turnPhase?: TurnPhase;
    blockedReason?: string;
    draftConfirmed?: boolean;
  }>(),
  {
    turnPhase: "ready",
    blockedReason: "",
    draftConfirmed: false,
  },
);

const emit = defineEmits<{
  request: [];
  checkConnection: [];
}>();

const confirmedNonSensitive = ref(false);

watch(
  () => props.transcript,
  () => {
    confirmedNonSensitive.value = false;
  },
);

const canRequest = computed(
  () =>
    confirmedNonSensitive.value &&
    props.draftConfirmed &&
    Boolean(props.transcript.trim()) &&
    !props.loading &&
    props.apiStatus === "connected" &&
    !props.blockedReason,
);
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    aria-labelledby="feedback-title"
  >
    <div class="mb-3">
      <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
        Optional demo feedback
      </p>
      <h2 id="feedback-title" class="text-base font-bold tracking-tight text-slate-900">
        Qwen communication feedback
      </h2>
    </div>

    <p class="mb-3 text-xs leading-5 text-slate-600">
      Stop listening first. Review and confirm the transcript draft, then send
      synthetic demo text only. Feedback is a recommendation-style response, not
      an action.
    </p>

    <div
      class="mb-3 rounded-lg border p-3"
      :class="
        apiStatus === 'connected'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : apiStatus === 'checking'
            ? 'border-amber-200 bg-amber-50 text-amber-950'
            : 'border-rose-200 bg-rose-50 text-rose-950'
      "
      role="status"
      aria-live="polite"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-semibold">
          {{
            apiStatus === "connected"
              ? "Local feedback API connected"
              : apiStatus === "checking"
                ? "Checking local feedback API…"
                : "Local feedback API not connected"
          }}
        </span>
        <button
          class="min-h-9 rounded-md border border-current px-3 py-1 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-wait disabled:opacity-60"
          type="button"
          :aria-label="apiStatus === 'checking' ? 'Checking local feedback API connection' : 'Retry local feedback API connection'"
          :disabled="apiStatus === 'checking'"
          @click="emit('checkConnection')"
        >
          {{ apiStatus === "checking" ? "Checking…" : "Check connection" }}
        </button>
      </div>
      <p v-if="apiStatus === 'disconnected'" class="mb-0 mt-2 text-xs leading-5">
        Start the local service from the
        <code class="rounded bg-white/70 px-1 py-0.5">desktop</code>
        folder with
        <code class="rounded bg-white/70 px-1 py-0.5">.\commands-backend.ps1</code>
        (Windows) or
        <code class="rounded bg-white/70 px-1 py-0.5">./commands-backend</code>
        (Unix), then check the connection again.
      </p>
    </div>

    <div
      v-if="blockedReason"
      class="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950"
      role="status"
    >
      {{ blockedReason }}
    </div>
    <div
      v-else-if="draftConfirmed"
      class="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-950"
      role="status"
    >
      Transcript draft confirmed for this turn. Request feedback when ready.
    </div>

    <label class="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
      <input
        v-model="confirmedNonSensitive"
        class="mt-1 h-4 w-4 shrink-0 accent-cyan-800"
        type="checkbox"
        :disabled="Boolean(blockedReason) && !draftConfirmed"
      />
      <span>I confirm this is synthetic, non-sensitive demo text and agree to send its transcript to Qwen.</span>
    </label>

    <button
      id="request-feedback"
      class="mt-3 min-h-11 w-full rounded-lg bg-cyan-900 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
      type="button"
      :disabled="!canRequest"
      @click="emit('request')"
    >
      {{ loading ? "Getting feedback…" : "Get Qwen demo feedback" }}
    </button>

    <p v-if="loading" class="mb-0 mt-2 text-xs leading-5 text-slate-600" role="status">
      Feedback is using the transcript already submitted. You do not need to speak or record it again while waiting.
    </p>

    <p v-if="errorMessage" class="mb-0 mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>
  </section>
</template>

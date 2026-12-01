<script setup lang="ts">
import { computed } from "vue";
import type { TurnPhase } from "../types/interaction";

const props = withDefaults(
  defineProps<{
    transcript: string;
    loading: boolean;
    errorMessage: string;
    apiStatus: "checking" | "connected" | "disconnected";
    turnPhase?: TurnPhase;
    blockedReason?: string;
    autoMode?: boolean;
  }>(),
  {
    turnPhase: "ready",
    blockedReason: "",
    autoMode: true,
  },
);

const emit = defineEmits<{
  request: [];
  checkConnection: [];
}>();

const canRetry = computed(
  () =>
    Boolean(props.transcript.trim()) &&
    !props.loading &&
    props.apiStatus === "connected" &&
    !props.blockedReason,
);

const statusCopy = computed(() => {
  if (props.loading || props.turnPhase === "awaiting_feedback") {
    return "Generating a recommend-only response…";
  }
  if (props.blockedReason) {
    return props.blockedReason;
  }
  if (props.turnPhase === "feedback_ready") {
    return "Response ready in the transcript.";
  }
  if (props.turnPhase === "listening" || props.turnPhase === "processing") {
    return "Finish the turn — a response starts automatically.";
  }
  if (props.apiStatus === "disconnected") {
    return "Local API offline — start ./commands backend, then retry.";
  }
  return props.autoMode
    ? "After each completed turn, AskOrAct responds automatically."
    : "Request a response when the turn is ready.";
});
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    aria-labelledby="feedback-title"
  >
    <div class="mb-3">
      <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
        Response
      </p>
      <h2 id="feedback-title" class="text-base font-bold tracking-tight text-slate-900">
        AskOrAct feedback
      </h2>
    </div>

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
              ? "Local API connected"
              : apiStatus === "checking"
                ? "Checking local API…"
                : "Local API not connected"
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
        From the
        <code class="rounded bg-white/70 px-1 py-0.5">desktop</code>
        folder run
        <code class="rounded bg-white/70 px-1 py-0.5">./commands backend</code>.
      </p>
    </div>

    <p
      class="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-700"
      role="status"
      aria-live="polite"
    >
      {{ statusCopy }}
    </p>

    <button
      id="request-feedback"
      class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
      type="button"
      :disabled="!canRetry"
      @click="emit('request')"
    >
      {{ loading ? "Responding…" : "Retry response" }}
    </button>

    <p v-if="errorMessage" class="mb-0 mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>
  </section>
</template>

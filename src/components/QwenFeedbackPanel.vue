<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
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

const { t } = useI18n();

const canRetry = computed(() => {
  if (!props.transcript.trim() || props.apiStatus !== "connected") {
    return false;
  }
  // While a reply is in flight, Send/Retry queues the next turn instead of no-op.
  if (props.loading) {
    return true;
  }
  return !props.blockedReason;
});

const statusCopy = computed(() => {
  if (props.loading || props.turnPhase === "awaiting_feedback") {
    return t("feedback.generating");
  }
  if (props.blockedReason) {
    return props.blockedReason;
  }
  if (props.turnPhase === "feedback_ready") {
    return t("feedback.ready");
  }
  if (props.turnPhase === "listening" || props.turnPhase === "processing") {
    return t("feedback.finishTurn");
  }
  if (props.apiStatus === "disconnected") {
    return t("feedback.apiOffline");
  }
  return props.autoMode ? t("feedback.autoHint") : t("feedback.manualHint");
});
</script>

<template>
  <section
    class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
    aria-labelledby="feedback-title"
  >
    <div class="mb-3 min-w-0">
      <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
        {{ t("feedback.eyebrow") }}
      </p>
      <h2 id="feedback-title" class="truncate text-base font-bold tracking-tight text-slate-900">
        {{ t("feedback.title") }}
      </h2>
    </div>

    <div
      class="mb-3 min-w-0 rounded-lg border p-3"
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
      <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span class="min-w-0 flex-1 break-words text-xs font-semibold">
          {{
            apiStatus === "connected"
              ? t("api.connected")
              : apiStatus === "checking"
                ? t("api.checking")
                : t("api.disconnectedLong")
          }}
        </span>
        <button
          class="min-h-9 rounded-md border border-current px-3 py-1 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-wait disabled:opacity-60"
          type="button"
          :aria-label="apiStatus === 'checking' ? t('api.checkingAria') : t('api.checkAria')"
          :disabled="apiStatus === 'checking'"
          @click="emit('checkConnection')"
        >
          {{ apiStatus === "checking" ? t("api.checkingShort") : t("api.checkConnection") }}
        </button>
      </div>
      <p v-if="apiStatus === 'disconnected'" class="mb-0 mt-2 text-xs leading-5">
        {{ t("api.backendHintPrefix") }}
        <code class="rounded bg-white/70 px-1 py-0.5">desktop</code>
        {{ t("api.backendHintMid") }}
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
      {{
        loading
          ? t("feedback.sendNext")
          : t("feedback.retry")
      }}
    </button>

    <p v-if="errorMessage" class="mb-0 mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800" role="alert">
      {{ errorMessage }}
    </p>
  </section>
</template>

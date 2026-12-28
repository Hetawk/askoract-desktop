<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

/**
 * Small, always visible way out of the patient kiosk for staff.
 * In an installed build it must be held for two seconds, or tapped five times
 * quickly (for staff who cannot press and hold, and for touch screens that
 * swallow long presses), so a patient does not wander into staff screens by a
 * stray tap. In development one click is enough.
 */
const props = withDefaults(defineProps<{ holdMs?: number }>(), {
  holdMs: import.meta.env.PROD ? 2000 : 0,
});
const emit = defineEmits<{ exit: [] }>();
const { t } = useI18n();

const holding = ref(false);
const hint = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
const TAPS_TO_EXIT = 5;
const TAP_WINDOW_MS = 3000;
let taps: number[] = [];

let hintTimer: ReturnType<typeof setTimeout> | undefined;
/** The hint answers a plain tap at once, then gets out of the way. */
function showHint() {
  hint.value = true;
  if (hintTimer !== undefined) clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    hint.value = false;
  }, 6000);
}

function cancel() {
  holding.value = false;
  if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function start() {
  if (props.holdMs <= 0) {
    emit("exit");
    return;
  }
  cancel();
  const now = Date.now();
  taps = [...taps.filter((at) => now - at < TAP_WINDOW_MS), now];
  if (taps.length >= TAPS_TO_EXIT) {
    taps = [];
    emit("exit");
    return;
  }
  holding.value = true;
  showHint();
  timer = setTimeout(() => {
    cancel();
    emit("exit");
  }, props.holdMs);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.repeat) return;
  if (props.holdMs <= 0) {
    emit("exit");
  } else {
    // Escape never leaves a locked kiosk by itself; it shows how staff exit.
    showHint();
  }
}
onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  cancel();
  if (hintTimer !== undefined) clearTimeout(hintTimer);
});
</script>

<template>
  <div class="relative flex shrink-0 items-center">
    <button
      type="button"
      class="relative flex min-h-12 items-center gap-2 overflow-hidden rounded-md border bg-white px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      :class="holding ? 'border-cyan-800 text-cyan-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'"
      :aria-label="holdMs > 0 ? t('kioskExit.holdAria') : t('kioskExit.label')"
      data-testid="kiosk-exit"
      @pointerdown="start"
      @pointerup="holdMs > 0 && cancel()"
      @pointerleave="holdMs > 0 && cancel()"
      @keydown.enter.prevent="!$event.repeat && start()"
      @keyup.enter="holdMs > 0 && cancel()"
    >
      <span
        v-if="holding"
        class="kiosk-exit-fill absolute inset-y-0 left-0 bg-cyan-100"
        :style="{ animationDuration: `${holdMs}ms` }"
        aria-hidden="true"
      />
      <svg v-if="holding" class="relative h-6 w-6 -rotate-90" viewBox="0 0 24 24" aria-hidden="true" data-testid="kiosk-exit-ring">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="3" />
        <circle
          class="kiosk-exit-ring"
          cx="12"
          cy="12"
          r="9"
          fill="none"
          stroke="currentColor"
          stroke-width="3"
          stroke-linecap="round"
          stroke-dasharray="56.5"
          :style="{ animationDuration: `${holdMs}ms` }"
        />
      </svg>
      <span class="relative">{{ holding ? t("kioskExit.keepHolding") : `‹ ${t("kioskExit.label")}` }}</span>
    </button>
    <p
      v-if="hint && holdMs > 0 && !holding"
      class="absolute left-0 top-full z-20 mt-2 w-80 rounded-xl border-2 border-cyan-800 bg-white px-4 py-3 text-base font-semibold leading-6 text-slate-900 shadow-lg"
      role="status"
      data-testid="kiosk-exit-hint"
    >
      {{ t("kioskExit.holdHint") }}
    </p>
  </div>
</template>

<style scoped>
.kiosk-exit-fill {
  animation: kiosk-exit-fill linear forwards;
}
.kiosk-exit-ring {
  animation: kiosk-exit-ring linear forwards;
}
@keyframes kiosk-exit-ring {
  from {
    stroke-dashoffset: 56.5;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes kiosk-exit-fill {
  from {
    width: 0;
  }
  to {
    width: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .kiosk-exit-fill {
    animation: none;
    width: 100%;
    opacity: 0.6;
  }
  .kiosk-exit-ring {
    animation: none;
  }
}
</style>

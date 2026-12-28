<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();

const STEPS = ["welcome", "talk", "camera", "sessions", "language", "safety"] as const;
const index = ref(0);
const dialog = ref<HTMLElement | null>(null);
const step = computed(() => STEPS[index.value]);
const isLast = computed(() => index.value === STEPS.length - 1);

watch(
  () => props.open,
  (open) => {
    if (open) {
      index.value = 0;
      void nextTick(() => dialog.value?.focus());
    }
  },
);

function onKeydown(event: KeyboardEvent) {
  if (!props.open) return;
  if (event.key === "Escape") {
    event.stopPropagation();
    emit("close");
  } else if (event.key === "ArrowRight" && !isLast.value) {
    index.value += 1;
  } else if (event.key === "ArrowLeft" && index.value > 0) {
    index.value -= 1;
  }
}
onMounted(() => window.addEventListener("keydown", onKeydown, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown, true));

const BUTTON =
  "min-h-10 rounded-md px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:opacity-40";
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    data-testid="app-tour"
  >
    <div
      ref="dialog"
      class="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      tabindex="-1"
    >
      <div class="flex items-start justify-between gap-3">
        <p class="m-0 text-xs font-bold uppercase tracking-wide text-cyan-900" data-testid="tour-count">
          {{ t("tour.count", { current: index + 1, total: STEPS.length }) }}
        </p>
        <button
          type="button"
          class="-mr-1 -mt-1 flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-800"
          :aria-label="t('tour.close')"
          data-testid="tour-close"
          @click="emit('close')"
        >
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <h2 id="tour-title" class="m-0 mt-1 text-xl font-bold tracking-tight text-slate-900">
        {{ t(`tour.steps.${step}.title`) }}
      </h2>
      <p class="m-0 mt-2 text-base leading-7 text-slate-700" data-testid="tour-body">
        {{ t(`tour.steps.${step}.body`) }}
      </p>
      <div class="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          :class="[BUTTON, 'text-slate-600 hover:bg-slate-100']"
          data-testid="tour-skip"
          @click="emit('close')"
        >
          {{ t("tour.skip") }}
        </button>
        <span class="flex-1" />
        <button
          type="button"
          :class="[BUTTON, 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50']"
          :disabled="index === 0"
          data-testid="tour-back"
          @click="index -= 1"
        >
          {{ t("tour.back") }}
        </button>
        <button
          type="button"
          :class="[BUTTON, 'bg-cyan-900 text-white hover:bg-cyan-950']"
          data-testid="tour-next"
          @click="isLast ? emit('close') : (index += 1)"
        >
          {{ isLast ? t("tour.done") : t("tour.next") }}
        </button>
      </div>
    </div>
  </div>
</template>

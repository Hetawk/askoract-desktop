<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

/** The large visit number with a copy button. No selecting first. */
const props = defineProps<{ value: string }>();
const { t } = useI18n();

const state = ref<"idle" | "copied" | "failed">("idle");
let timer: ReturnType<typeof setTimeout> | undefined;

function reset() {
  clearTimeout(timer);
  state.value = "idle";
}

async function copy() {
  reset();
  try {
    await navigator.clipboard.writeText(props.value);
    state.value = "copied";
  } catch {
    state.value = "failed";
  }
  timer = setTimeout(reset, 2000);
}

watch(() => props.value, reset);
onBeforeUnmount(reset);
</script>

<template>
  <div class="flex flex-col items-start">
    <div class="flex items-center gap-2">
      <p class="m-0 cursor-pointer text-5xl font-black leading-none tabular-nums text-cyan-900" @click="copy">{{ value }}</p>
      <button type="button" class="grid h-11 w-11 shrink-0 place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" :class="state === 'copied' ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-300 bg-white text-slate-700 hover:border-cyan-800 hover:bg-cyan-50'" :title="t('incoming.copy.hint')" :aria-label="t('incoming.copy.hint')" data-testid="incoming-copy-number" @click="copy">
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="state === 'copied'" d="M5 13l4 4L19 7" />
          <path v-else d="M9 9h10v11H9zM5 15V4h10" />
        </svg>
      </button>
    </div>
    <p class="m-0 mt-1 min-h-4 text-xs font-bold" :class="state === 'failed' ? 'text-rose-700' : 'text-emerald-700'" role="status">{{ state === "idle" ? "" : t(`incoming.copy.${state}`) }}</p>
  </div>
</template>

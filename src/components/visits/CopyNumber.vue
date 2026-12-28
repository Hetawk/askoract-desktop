<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

/** The large visit number. One click copies it, with no selecting first. */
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
  <button type="button" class="rounded-lg px-2 py-1 text-left hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" :title="t('incoming.copy.hint')" data-testid="incoming-copy-number" @click="copy">
    <span class="block text-5xl font-black leading-none tabular-nums text-cyan-900">{{ value }}</span>
    <span class="mt-1 block text-xs font-bold" :class="state === 'failed' ? 'text-rose-700' : state === 'copied' ? 'text-emerald-700' : 'text-slate-500'" role="status">{{ t(`incoming.copy.${state === "idle" ? "hint" : state}`) }}</span>
  </button>
</template>

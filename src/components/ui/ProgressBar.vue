<script setup lang="ts">
import { computed } from "vue";

/** For waits of known length: shows how far along it is, in words and as a bar. */
const props = defineProps<{
  /** 0 to 100. */
  value: number;
  label: string;
}>();

const percent = computed(() =>
  Math.min(100, Math.max(0, Math.round(Number.isFinite(props.value) ? props.value : 0))),
);
</script>

<template>
  <div class="w-full" data-testid="progress-bar">
    <div class="mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold text-slate-700">
      <span class="min-w-0 truncate">{{ label }}</span>
      <span class="shrink-0 tabular-nums">{{ percent }}%</span>
    </div>
    <div
      class="h-2 w-full overflow-hidden rounded-full bg-slate-200"
      role="progressbar"
      :aria-label="label"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
    >
      <div
        class="h-full rounded-full bg-cyan-800 transition-[width] duration-200 motion-reduce:transition-none"
        :style="{ width: `${percent}%` }"
      />
    </div>
  </div>
</template>

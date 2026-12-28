<script setup lang="ts">
/** Placeholder for content that is loading: grey lines in the shape of the text. */
withDefaults(defineProps<{ lines?: number; label: string }>(), { lines: 3 });
const WIDTHS = ["w-11/12", "w-4/5", "w-2/3", "w-3/4", "w-1/2"];
</script>

<template>
  <div class="space-y-2" role="status" :aria-label="label" data-testid="skeleton-lines">
    <div
      v-for="index in lines"
      :key="index"
      class="h-3.5 rounded bg-slate-200 motion-safe:animate-pulse"
      :class="WIDTHS[(index - 1) % WIDTHS.length]"
    />
    <span class="sr-only">{{ label }}</span>
  </div>
</template>

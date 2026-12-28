<script setup lang="ts">
const paths = {
  ask: "M5 17H3V4h18v13h-9l-6 4v-4H5ZM10 9a2.1 2.1 0 1 1 3 1.9c-.7.4-1 .6-1 1.1M12 14h.01",
  commit: "M3 4h9l9 9-8 8-10-10V4Zm5 3.5a.7.7 0 1 0 .01 0",
  abstain: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 9v6m4-6v6",
  escalate: "M14 20v-1a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v1M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm3 5h7m-3-3 3 3-3 3",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  bookmark: "M6 3h12v18l-6-4-6 4V3Z",
  arrow: "m9 6 6 6-6 6",
  source: "M8 3h8v4H8ZM7 5H4v16h16V5h-3M8 12h8m-8 4h6",
};
defineProps<{ name: keyof typeof paths; filled?: boolean }>();
</script>

<template>
  <svg viewBox="0 0 24 24" :fill="filled ? 'currentColor' : 'none'" aria-hidden="true"
    stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[name]" />
  </svg>
</template>

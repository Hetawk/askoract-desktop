<script setup lang="ts">
/** For short waits of unknown length: a spinner that always says what is happening. */
defineProps<{ label: string }>();
</script>

<template>
  <span class="inline-flex items-center gap-2" role="status" aria-live="polite" data-testid="spinner-label">
    <span
      class="h-4 w-4 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"
      aria-hidden="true"
    />
    <span>{{ label }}</span>
  </span>
</template>

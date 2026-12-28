<script setup lang="ts">
/** One large, whole-card touch target for a kiosk choice. */
defineProps<{
  title: string;
  description?: string;
  /** SVG path data (24 × 24), drawn for this app. */
  icon: string;
  selected?: boolean;
}>();
defineEmits<{ choose: [] }>();
</script>

<template>
  <button
    type="button"
    class="flex min-h-32 w-full items-center gap-5 rounded-2xl border-2 bg-white p-6 text-left shadow-sm transition-colors focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
    :class="selected ? 'border-cyan-800 bg-cyan-50' : 'border-slate-200 hover:border-cyan-600'"
    :aria-pressed="selected"
    @click="$emit('choose')"
  >
    <span
      class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl"
      :class="selected ? 'bg-cyan-900 text-white' : 'bg-cyan-50 text-cyan-900'"
      aria-hidden="true"
    >
      <svg class="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path :d="icon" />
      </svg>
    </span>
    <span class="min-w-0 flex-1">
      <span class="block text-2xl font-bold leading-8 text-slate-900">{{ title }}</span>
      <span v-if="description" class="mt-1 block text-lg leading-7 text-slate-600">{{ description }}</span>
    </span>
    <svg class="h-7 w-7 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  </button>
</template>

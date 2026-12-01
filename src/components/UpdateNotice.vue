<script setup lang="ts">
defineProps<{
  status: "available" | "downloading" | "error";
  version: string;
  progress: number | null;
  errorMessage: string;
}>();

defineEmits<{
  check: [];
  dismiss: [];
  install: [];
}>();
</script>

<template>
  <section
    class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3"
    :role="status === 'error' ? 'alert' : 'status'"
    aria-live="polite"
    aria-label="Desktop update"
  >
    <div class="min-w-0">
      <p class="mb-0 font-bold text-cyan-950">
        {{
          status === "available"
            ? `AskOrAct Desktop ${version} is available`
            : status === "downloading"
              ? `Installing AskOrAct Desktop ${version}`
              : "Could not check or install the desktop update"
        }}
      </p>
      <p v-if="status === 'available'" class="mb-0 text-sm text-cyan-900">
        Install now and restart the app, or choose Later.
      </p>
      <p v-else-if="status === 'downloading'" class="mb-0 text-sm text-cyan-900">
        {{ progress === null ? "Downloading update…" : `Downloading update · ${progress}%` }}
      </p>
      <p v-else class="mb-0 text-sm text-cyan-900">{{ errorMessage }}</p>
      <progress
        v-if="status === 'downloading'"
        class="mt-2 h-2 w-full max-w-sm"
        :value="progress ?? undefined"
        max="100"
        aria-label="Update download progress"
      />
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <button
        v-if="status === 'available'"
        type="button"
        class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
        @click="$emit('install')"
      >
        Install and restart
      </button>
      <button
        v-else-if="status === 'downloading'"
        type="button"
        class="min-h-10 rounded-lg border border-cyan-300 px-3 text-sm font-bold text-cyan-950"
        disabled
      >
        Installing…
      </button>
      <button
        v-else
        type="button"
        class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
        @click="$emit('check')"
      >
        Try again
      </button>
      <button
        v-if="status === 'available'"
        type="button"
        class="min-h-10 rounded-lg border border-cyan-300 px-3 text-sm font-bold text-cyan-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
        @click="$emit('dismiss')"
      >
        Later
      </button>
    </div>
  </section>
</template>

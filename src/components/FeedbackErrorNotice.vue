<script setup lang="ts">
import { useI18n } from "vue-i18n";

defineProps<{
  message: string;
  canRetry: boolean;
}>();

const emit = defineEmits<{
  retry: [];
  dismiss: [];
}>();

const { t } = useI18n();
</script>

<template>
  <section
    class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-rose-950"
    role="alert"
    data-testid="feedback-error-notice"
  >
    <div class="min-w-0 flex-1 basis-64">
      <p class="m-0 text-sm font-bold">{{ t("feedback.errorTitle") }}</p>
      <p class="m-0 mt-0.5 text-xs font-medium leading-5">{{ message }}</p>
    </div>
    <button
      class="min-h-10 rounded-md bg-rose-900 px-3 text-sm font-bold text-white hover:bg-rose-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-950 disabled:opacity-60"
      type="button"
      :disabled="!canRetry"
      data-testid="feedback-error-retry"
      @click="emit('retry')"
    >
      {{ t("feedback.retryReply") }}
    </button>
    <button
      class="min-h-10 rounded-md border border-rose-700 bg-white px-3 text-sm font-bold text-rose-950 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-950"
      type="button"
      data-testid="feedback-error-dismiss"
      @click="emit('dismiss')"
    >
      {{ t("feedback.dismissError") }}
    </button>
  </section>
</template>

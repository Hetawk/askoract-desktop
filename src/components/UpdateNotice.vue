<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{
  status: "available" | "downloading" | "ready" | "error";
  version: string;
  progress: number | null;
  errorMessage: string;
}>();

defineEmits<{
  check: [];
  dismiss: [];
  install: [];
  restartNow: [];
  restartLater: [];
}>();

const { t } = useI18n();

const title = computed(() => {
  switch (props.status) {
    case "available":
      return t("update.available", { version: props.version });
    case "downloading":
      return t("update.installing", { version: props.version });
    case "ready":
      return t("update.ready", { version: props.version });
    default:
      return t("update.failed");
  }
});

const detail = computed(() => {
  switch (props.status) {
    case "available":
      return t("update.installHint");
    case "downloading":
      return props.progress === null
        ? t("update.downloading")
        : t("update.downloadingPct", { progress: props.progress });
    case "ready":
      return t("update.readyHint");
    default:
      return props.errorMessage;
  }
});
</script>

<template>
  <section
    class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3"
    :role="status === 'error' ? 'alert' : 'status'"
    aria-live="polite"
    :aria-label="t('update.aria')"
    data-testid="update-notice"
  >
    <div class="min-w-0 flex-1">
      <p class="mb-0 font-bold text-cyan-950">
        {{ title }}
      </p>
      <p class="mb-0 text-sm text-cyan-900">
        {{ detail }}
      </p>
      <div
        v-if="status === 'downloading'"
        class="mt-2 max-w-sm"
      >
        <progress
          class="h-2.5 w-full overflow-hidden rounded-full"
          :value="progress ?? undefined"
          max="100"
          :aria-label="t('update.progressAria')"
          data-testid="update-progress"
        />
        <p
          class="mb-0 mt-1 text-xs font-semibold text-cyan-900"
          data-testid="update-progress-label"
        >
          {{
            progress === null
              ? t("update.downloading")
              : t("update.downloadingPct", { progress })
          }}
        </p>
      </div>
    </div>
    <div class="flex shrink-0 flex-wrap items-center gap-2">
      <template v-if="status === 'available'">
        <button
          type="button"
          class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
          data-testid="update-download"
          @click="$emit('install')"
        >
          {{ t("update.downloadUpdate") }}
        </button>
        <button
          type="button"
          class="min-h-10 rounded-lg border border-cyan-300 px-3 text-sm font-bold text-cyan-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
          data-testid="update-later"
          @click="$emit('dismiss')"
        >
          {{ t("update.later") }}
        </button>
      </template>
      <button
        v-else-if="status === 'downloading'"
        type="button"
        class="min-h-10 rounded-lg border border-cyan-300 px-3 text-sm font-bold text-cyan-950"
        disabled
        data-testid="update-installing"
      >
        {{ t("update.installingBtn") }}
      </button>
      <template v-else-if="status === 'ready'">
        <button
          type="button"
          class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
          data-testid="update-restart-now"
          @click="$emit('restartNow')"
        >
          {{ t("update.restartNow") }}
        </button>
        <button
          type="button"
          class="min-h-10 rounded-lg border border-cyan-300 px-3 text-sm font-bold text-cyan-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
          data-testid="update-restart-later"
          @click="$emit('restartLater')"
        >
          {{ t("update.restartLater") }}
        </button>
      </template>
      <button
        v-else
        type="button"
        class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-900"
        data-testid="update-retry"
        @click="$emit('check')"
      >
        {{ t("update.tryAgain") }}
      </button>
    </div>
  </section>
</template>

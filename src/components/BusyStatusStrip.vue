<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { AgentUiStatus } from "../types/agentStatus";
import { isBusyAttentionStatus } from "../types/agentStatus";

const props = defineProps<{
  status: AgentUiStatus;
  label: string;
  queueNotice?: string;
}>();

const { t } = useI18n();

const visible = computed(() => isBusyAttentionStatus(props.status));
</script>

<template>
  <div
    v-if="visible"
    class="busy-status-strip flex shrink-0 flex-col gap-1.5 rounded-xl border border-cyan-200 bg-cyan-50/90 px-3 py-2.5 shadow-sm"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    data-testid="busy-status-strip"
  >
    <div class="flex min-w-0 flex-wrap items-center gap-2">
      <span
        class="relative flex h-2.5 w-2.5 shrink-0"
        aria-hidden="true"
      >
        <span
          class="absolute inline-flex h-full w-full rounded-full bg-cyan-500 opacity-60 motion-safe:animate-ping"
        />
        <span class="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyan-700" />
      </span>
      <p class="m-0 min-w-0 flex-1 text-sm font-bold text-cyan-950">
        {{ label }}
      </p>
    </div>
    <div
      class="busy-bar h-1.5 w-full overflow-hidden rounded-full bg-cyan-100"
      :aria-label="t('agent.busyProgressAria')"
    >
      <div class="busy-bar-fill h-full w-1/3 rounded-full bg-cyan-700" />
    </div>
    <p
      v-if="queueNotice"
      class="m-0 text-xs font-medium text-cyan-900"
      data-testid="queue-notice"
    >
      {{ queueNotice }}
    </p>
  </div>
</template>

<style scoped>
.busy-bar-fill {
  animation: busy-slide 1.35s ease-in-out infinite;
}

@media (prefers-reduced-motion: reduce) {
  .busy-bar-fill {
    animation: none;
    width: 55%;
    opacity: 0.85;
  }
}

@keyframes busy-slide {
  0% {
    transform: translateX(-120%);
  }
  100% {
    transform: translateX(320%);
  }
}
</style>

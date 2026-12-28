<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { ConnectionStatus } from "../../services/connections";

/** Always-visible status of the model and the database, in words and colour. */
const props = defineProps<{ status: ConnectionStatus | null }>();
const { t } = useI18n();

type Tone = "ok" | "down" | "off" | "unknown";
const TONES: Record<Tone, { chip: string; dot: string }> = {
  ok: { chip: "border-emerald-200 bg-emerald-50 text-emerald-800", dot: "bg-emerald-600" },
  down: { chip: "border-rose-200 bg-rose-50 text-rose-800", dot: "bg-rose-600" },
  off: { chip: "border-slate-200 bg-slate-50 text-slate-600", dot: "bg-slate-400" },
  unknown: { chip: "border-slate-200 bg-slate-50 text-slate-600", dot: "bg-amber-500" },
};

const chips = computed(() => {
  const status = props.status;
  const model: Tone = !status ? "unknown" : status.model ? "ok" : "down";
  const database: Tone = !status
    ? "unknown"
    : !status.database.configured
      ? "off"
      : status.database.reachable
        ? "ok"
        : "down";
  return [
    { id: "model", tone: model, label: t(`connections.model.${model}`) },
    { id: "database", tone: database, label: t(`connections.database.${database}`) },
  ];
});
</script>

<template>
  <span
    v-for="chip in chips"
    :key="chip.id"
    class="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-semibold"
    :class="TONES[chip.tone].chip"
    role="status"
    :data-testid="`connection-${chip.id}`"
    :data-tone="chip.tone"
  >
    <span class="h-1.5 w-1.5 shrink-0 rounded-full" :class="TONES[chip.tone].dot" aria-hidden="true" />
    <span class="truncate">{{ chip.label }}</span>
  </span>
</template>

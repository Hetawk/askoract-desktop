<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { buildDataExport, filterByDateRange, sessionsToCsv } from "../../services/dataExport";
import { recordExport } from "../../services/exportLog";
import { saveReportFileAs } from "../../services/reportExport";
import type { ConversationSession } from "../../services/sessions";
import SpinnerLabel from "../ui/SpinnerLabel.vue";

/** Data export for research or hand-over: sessions in a date range, as JSON or CSV. */
const props = defineProps<{ sessions: ConversationSession[] }>();
const { t } = useI18n();

const from = ref("");
const to = ref("");
const state = ref<{ kind: "idle" | "working" | "cancelled" | "failed" } | { kind: "saved"; path: string }>({ kind: "idle" });
const inRange = computed(() => filterByDateRange(props.sessions, from.value, to.value));

async function exportAs(kind: "json" | "csv") {
  if (state.value.kind === "working" || inRange.value.length === 0) return;
  state.value = { kind: "working" };
  const stamp = `${from.value || "start"}-to-${to.value || "today"}`;
  try {
    const contents =
      kind === "json"
        ? `${JSON.stringify(await buildDataExport(inRange.value, t("report.notice"), { from: from.value, to: to.value }), null, 2)}\n`
        : sessionsToCsv(inRange.value);
    const path = await saveReportFileAs(`askoract-sessions-${stamp}.${kind}`, contents);
    if (path) recordExport({ sessionId: "*", kind, target: path });
    state.value = path ? { kind: "saved", path } : { kind: "cancelled" };
  } catch {
    state.value = { kind: "failed" };
  }
}

const FIELD =
  "mt-1 block min-h-10 rounded-md border border-slate-300 bg-white px-2.5 text-sm font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800";
const BUTTON =
  "min-h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:opacity-50";
</script>

<template>
  <details class="rounded-xl border border-slate-200 bg-white print:hidden" data-testid="data-export">
    <summary class="cursor-pointer px-4 py-2.5 text-sm font-bold text-slate-800">{{ t("dataExport.title") }}</summary>
    <div class="flex flex-wrap items-end gap-3 border-t border-slate-100 px-4 py-3">
      <p class="m-0 basis-full text-xs leading-5 text-slate-600">{{ t("dataExport.body") }}</p>
      <label class="text-xs font-bold text-slate-700">
        {{ t("dataExport.from") }}
        <input v-model="from" type="date" :class="FIELD" data-testid="data-export-from" />
      </label>
      <label class="text-xs font-bold text-slate-700">
        {{ t("dataExport.to") }}
        <input v-model="to" type="date" :class="FIELD" data-testid="data-export-to" />
      </label>
      <button type="button" :class="BUTTON" :disabled="inRange.length === 0 || state.kind === 'working'" data-testid="data-export-json" @click="exportAs('json')">
        {{ t("dataExport.json") }}
      </button>
      <button type="button" :class="BUTTON" :disabled="inRange.length === 0 || state.kind === 'working'" data-testid="data-export-csv" @click="exportAs('csv')">
        {{ t("dataExport.csv") }}
      </button>
      <p class="m-0 text-sm font-semibold text-slate-700" data-testid="data-export-count">
        {{ t("dataExport.count", inRange.length) }}
      </p>
      <p v-if="state.kind === 'working'" class="m-0 basis-full text-sm font-medium text-slate-800"><SpinnerLabel :label="t('report.saving')" /></p>
      <p v-else-if="state.kind === 'saved'" class="m-0 basis-full break-all rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-sm font-semibold text-emerald-900" role="status" data-testid="data-export-saved">
        {{ t("report.savedTo", { path: state.path }) }}
      </p>
      <p v-else-if="state.kind === 'cancelled'" class="m-0 basis-full text-sm font-medium text-slate-700" role="status">{{ t("report.cancelled") }}</p>
      <p v-else-if="state.kind === 'failed'" class="m-0 basis-full rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-sm font-semibold text-rose-900" role="alert">{{ t("report.saveFailed") }}</p>
    </div>
  </details>
</template>

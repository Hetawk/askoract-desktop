<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { saveReportFile } from "../../services/reportExport";
import {
  buildSessionReport,
  reportFileName,
  reportToHtml,
  reportToJson,
  type ReportLabels,
} from "../../services/sessionReport";
import type { ConversationSession } from "../../services/sessions";

const props = defineProps<{ session: ConversationSession }>();
const { t, locale } = useI18n();

const report = computed(() => buildSessionReport(props.session, t("report.notice")));
const labels = computed<ReportLabels>(() => ({
  heading: t("report.heading"),
  notice: t("report.notice"),
  started: t("report.started"),
  ended: t("report.ended"),
  turns: t("report.turns"),
  models: t("report.models"),
  said: t("report.said"),
  recommended: t("report.recommended"),
}));
const savedTo = ref("");
const saveFailed = ref(false);
watch(
  () => props.session.id,
  () => {
    savedTo.value = "";
    saveFailed.value = false;
  },
);

function time(iso: string): string {
  try {
    return new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function save(kind: "json" | "html") {
  saveFailed.value = false;
  savedTo.value = "";
  const contents =
    kind === "json"
      ? reportToJson(report.value)
      : reportToHtml(report.value, labels.value, locale.value);
  try {
    savedTo.value = await saveReportFile(reportFileName(report.value, kind), contents);
  } catch {
    saveFailed.value = true;
  }
}

function printReport() {
  window.print();
}

const BUTTON =
  "min-h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800";
</script>

<template>
  <article class="flex min-h-0 flex-col" data-testid="session-report">
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 pb-3 print:hidden">
      <button
        type="button"
        class="min-h-10 rounded-md bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="report-save"
        @click="save('html')"
      >
        {{ t("report.save") }}
      </button>
      <button type="button" :class="BUTTON" data-testid="report-print" @click="printReport">
        {{ t("report.print") }}
      </button>
      <button type="button" :class="BUTTON" data-testid="report-export-json" @click="save('json')">
        {{ t("report.exportJson") }}
      </button>
      <p class="m-0 basis-full text-xs leading-5 text-slate-600">{{ t("report.exportHint") }}</p>
      <p
        v-if="savedTo"
        class="m-0 basis-full rounded-md bg-emerald-50 px-2.5 py-2 text-xs font-medium text-emerald-900"
        role="status"
        data-testid="report-saved"
      >
        {{ t("report.savedTo", { path: savedTo }) }}
      </p>
      <p
        v-if="saveFailed"
        class="m-0 basis-full rounded-md bg-rose-50 px-2.5 py-2 text-xs font-medium text-rose-900"
        role="alert"
        data-testid="report-save-failed"
      >
        {{ t("report.saveFailed") }}
      </p>
    </div>

    <div class="print-area min-h-0 flex-1 overflow-y-auto pt-3">
      <h2 class="m-0 text-xl font-bold tracking-tight text-slate-900">{{ t("report.heading") }}</h2>
      <p class="m-0 mt-1 text-sm text-slate-600">{{ report.title }}</p>
      <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt class="text-slate-500">{{ t("report.started") }}</dt>
        <dd class="m-0">{{ time(report.started_at) }}</dd>
        <dt class="text-slate-500">{{ t("report.ended") }}</dt>
        <dd class="m-0">{{ time(report.ended_at) }}</dd>
        <dt class="text-slate-500">{{ t("report.turns") }}</dt>
        <dd class="m-0">{{ report.turn_count }}</dd>
        <dt class="text-slate-500">{{ t("report.models") }}</dt>
        <dd class="m-0">{{ report.models.join(", ") || "—" }}</dd>
      </dl>
      <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {{ t("report.notice") }}
      </p>
      <section
        v-for="turn in report.turns"
        :key="turn.index"
        class="border-t border-slate-200 py-3"
        data-testid="report-turn"
      >
        <p class="m-0 text-xs font-semibold text-slate-500">{{ turn.index }}. {{ time(turn.at) }}</p>
        <h3 class="m-0 mt-2 text-xs font-bold uppercase tracking-wide text-cyan-900">{{ t("report.said") }}</h3>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{{ turn.said }}</p>
        <h3 class="m-0 mt-2 text-xs font-bold uppercase tracking-wide text-cyan-900">
          {{ t("report.recommended") }}<span v-if="turn.model"> · {{ turn.model }}</span>
        </h3>
        <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{{ turn.recommended }}</p>
      </section>
    </div>
  </article>
</template>

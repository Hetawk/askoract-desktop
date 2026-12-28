<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { APP_VERSION } from "../../services/appVersion";
import { buildDataExport, sessionsToCsv } from "../../services/dataExport";
import { exportLogFor, recordExport, type ExportKind, type ExportLogEntry } from "../../services/exportLog";
import { renderReportPdf } from "../../services/pdf/renderReportPdf";
import { printReport, saveReportBytesAs, saveReportFileAs } from "../../services/reportExport";
import {
  buildSessionReport,
  reportFileName,
  reportToBlocks,
  reportToHtml,
  type ReportLabels,
} from "../../services/sessionReport";
import type { ConversationSession } from "../../services/sessions";
import SpinnerLabel from "../ui/SpinnerLabel.vue";

/**
 * One session as a report. The page shown here is the print preview: what
 * you see is what Print and Save report (PDF) produce.
 */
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
  sessionId: t("report.sessionId"),
  reviewedBy: t("report.reviewedBy"),
  notReviewed: t("report.notReviewed"),
}));

type Outcome =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "saved"; path: string }
  | { kind: "cancelled" }
  | { kind: "printing" }
  | { kind: "error"; message: string };

const outcome = ref<Outcome>({ kind: "idle" });
const busy = computed(() => outcome.value.kind === "working");
const log = ref<ExportLogEntry[]>(exportLogFor(props.session.id));
watch(
  () => props.session.id,
  (sessionId) => {
    outcome.value = { kind: "idle" };
    log.value = exportLogFor(sessionId);
  },
);

function time(value: string | number): string {
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(value),
    );
  } catch {
    return String(value);
  }
}

function remember(kind: ExportKind, target: string) {
  recordExport({ sessionId: props.session.id, kind, target });
  log.value = exportLogFor(props.session.id);
}

/** Every press ends in a visible result: saved (with the path), cancelled, or an error. */
async function save(kind: "pdf" | "html" | "json" | "csv") {
  if (busy.value) return;
  outcome.value = { kind: "working", label: t(kind === "pdf" ? "report.makingPdf" : "report.saving") };
  const fileName = reportFileName(report.value, kind);
  try {
    let path: string | null;
    if (kind === "pdf") {
      const pdf = renderReportPdf(reportToBlocks(report.value, labels.value, locale.value), {
        header: t("slip.clinic"),
        headerRight: `${t("report.heading")} · ${time(report.value.started_at)}`,
        footer: `AskOrAct ${APP_VERSION} · ${t("report.footer")}`,
        pageLabel: (page, pages) => t("report.page", { page, pages }),
      });
      path = await saveReportBytesAs(fileName, pdf);
    } else if (kind === "json") {
      const exported = await buildDataExport([props.session], t("report.notice"));
      path = await saveReportFileAs(fileName, `${JSON.stringify(exported, null, 2)}\n`);
    } else if (kind === "csv") {
      path = await saveReportFileAs(fileName, sessionsToCsv([props.session]));
    } else {
      path = await saveReportFileAs(fileName, reportToHtml(report.value, labels.value, locale.value));
    }
    if (path) remember(kind, path);
    outcome.value = path ? { kind: "saved", path } : { kind: "cancelled" };
  } catch {
    outcome.value = { kind: "error", message: t("report.saveFailed") };
  }
}

async function print() {
  if (busy.value) return;
  outcome.value = { kind: "working", label: t("report.openingPrint") };
  try {
    await printReport();
    remember("print", "");
    outcome.value = { kind: "printing" };
  } catch {
    outcome.value = { kind: "error", message: t("report.printFailed") };
  }
}

const BUTTON =
  "min-h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:opacity-60";
const FORMATS = ["html", "json", "csv"] as const;
</script>

<template>
  <article class="flex min-h-0 flex-col" data-testid="session-report">
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 pb-3 print:hidden">
      <button
        type="button"
        class="min-h-10 rounded-md bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:opacity-60"
        :disabled="busy"
        data-testid="report-save"
        @click="save('pdf')"
      >
        {{ t("report.savePdf") }}
      </button>
      <button type="button" :class="BUTTON" :disabled="busy" data-testid="report-print" @click="print">
        {{ t("report.print") }}
      </button>
      <details class="relative" data-testid="report-more">
        <summary :class="[BUTTON, 'flex cursor-pointer list-none items-center']">{{ t("report.moreFormats") }}</summary>
        <div class="absolute left-0 z-20 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <button
            v-for="format in FORMATS"
            :key="format"
            type="button"
            class="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-cyan-800 disabled:opacity-60"
            :disabled="busy"
            :data-testid="`report-save-${format}`"
            @click="save(format)"
          >
            <span class="block text-sm font-bold text-slate-900">{{ t(`report.formats.${format}.name`) }}</span>
            <span class="block text-xs leading-5 text-slate-600">{{ t(`report.formats.${format}.use`) }}</span>
          </button>
        </div>
      </details>
      <p class="m-0 basis-full text-xs leading-5 text-slate-600">{{ t("report.exportHint") }}</p>
      <p v-if="outcome.kind === 'working'" class="m-0 basis-full rounded-md bg-slate-100 px-2.5 py-2 text-sm font-medium text-slate-800" data-testid="report-working">
        <SpinnerLabel :label="outcome.label" />
      </p>
      <p v-else-if="outcome.kind === 'saved'" class="m-0 basis-full break-all rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-sm font-semibold text-emerald-900" role="status" data-testid="report-saved">
        {{ t("report.savedTo", { path: outcome.path }) }}
      </p>
      <p v-else-if="outcome.kind === 'cancelled'" class="m-0 basis-full rounded-md bg-slate-100 px-2.5 py-2 text-sm font-medium text-slate-700" role="status" data-testid="report-cancelled">
        {{ t("report.cancelled") }}
      </p>
      <p v-else-if="outcome.kind === 'printing'" class="m-0 basis-full rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-sm font-semibold text-emerald-900" role="status" data-testid="report-printing">
        {{ t("report.printOpened") }}
      </p>
      <p v-else-if="outcome.kind === 'error'" class="m-0 basis-full rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-sm font-semibold text-rose-900" role="alert" data-testid="report-error">
        {{ outcome.message }}
      </p>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-4 print:bg-white print:p-0">
      <p class="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 print:hidden">{{ t("report.preview") }}</p>
      <div class="print-area mx-auto max-w-3xl bg-white p-8 shadow-sm print:max-w-none print:p-0 print:shadow-none" data-testid="report-page">
        <div class="flex items-baseline justify-between gap-4 border-b border-slate-300 pb-2 text-xs text-slate-600">
          <span class="font-bold text-slate-900">{{ t("slip.clinic") }}</span>
          <span>{{ time(report.started_at) }}</span>
        </div>
        <h2 class="m-0 mt-4 text-xl font-bold tracking-tight text-slate-900">{{ t("report.heading") }}</h2>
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
          <dt class="text-slate-500">{{ t("report.sessionId") }}</dt>
          <dd class="m-0 break-all">{{ report.session_id }}</dd>
          <dt class="text-slate-500">{{ t("report.reviewedBy") }}</dt>
          <dd class="m-0">{{ report.reviewed_by ?? t("report.notReviewed") }}</dd>
        </dl>
        <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{{ t("report.notice") }}</p>
        <section v-for="turn in report.turns" :key="turn.index" class="break-inside-avoid border-t border-slate-200 py-3" data-testid="report-turn">
          <p class="m-0 text-xs font-semibold text-slate-500">{{ turn.index }}. {{ time(turn.at) }}</p>
          <h3 class="m-0 mt-2 text-xs font-bold uppercase tracking-wide text-cyan-900">{{ t("report.said") }}</h3>
          <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{{ turn.said }}</p>
          <h3 class="m-0 mt-2 text-xs font-bold uppercase tracking-wide text-cyan-900">
            {{ t("report.recommended") }}<span v-if="turn.model"> · {{ turn.model }}</span>
          </h3>
          <p class="m-0 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{{ turn.recommended }}</p>
        </section>
        <p class="m-0 mt-4 border-t border-slate-300 pt-2 text-[0.7rem] leading-4 text-slate-500">
          AskOrAct {{ APP_VERSION }} · {{ t("report.footer") }}
        </p>
      </div>

      <section class="mx-auto mt-4 max-w-3xl print:hidden" :aria-label="t('report.log.title')" data-testid="report-log">
        <h3 class="m-0 text-xs font-bold uppercase tracking-wide text-slate-500">{{ t("report.log.title") }}</h3>
        <p v-if="log.length === 0" class="m-0 mt-1 text-sm text-slate-600">{{ t("report.log.empty") }}</p>
        <ul v-else class="m-0 mt-1 list-none space-y-1 p-0 text-sm text-slate-700">
          <li v-for="entry in log" :key="`${entry.at}-${entry.kind}`" class="break-all" data-testid="report-log-entry">
            {{ time(entry.at) }} · {{ t(`report.log.${entry.kind}`) }}<span v-if="entry.target"> · {{ entry.target }}</span>
          </li>
        </ul>
      </section>
    </div>
  </article>
</template>

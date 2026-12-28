<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { QueueState } from "../../composables/useVisitQueue";
import {
  fetchVisitByToken,
  fetchVisitDetail,
  VISIT_STATUSES,
  type QueueVisit,
  type VisitStatus,
} from "../../services/visits";
import SkeletonLines from "../ui/SkeletonLines.vue";

/** Today's check-ins for staff: who is waiting, and what they told the kiosk. */
const props = defineProps<{ visits: QueueVisit[]; state: QueueState }>();
const emit = defineEmits<{ status: [visitId: string, status: VisitStatus]; retry: [] }>();
const { t, locale } = useI18n();

const selectedId = ref("");
const scanned = ref<QueueVisit | null>(null);
const code = ref("");
const scanMessage = ref("");
const selected = computed(
  () =>
    props.visits.find((visit) => visit.visitId === selectedId.value) ??
    (scanned.value?.visitId === selectedId.value ? scanned.value : null) ??
    props.visits.find((visit) => visit.status !== "done") ??
    props.visits[0] ??
    null,
);

/**
 * The list carries only number, name initial and status. The details are
 * fetched when a visit is opened, which the server records.
 */
const detail = ref<QueueVisit | null>(null);
const detailState = ref<"idle" | "loading" | "failed">("idle");
let detailRequest = 0;
watch(
  () => selected.value?.visitId ?? "",
  async (visitId) => {
    const request = ++detailRequest;
    detail.value = scanned.value?.visitId === visitId ? scanned.value : null;
    if (!visitId || detail.value) {
      detailState.value = "idle";
      return;
    }
    detailState.value = "loading";
    try {
      const loaded = await fetchVisitDetail(visitId);
      if (request !== detailRequest) return;
      detail.value = loaded;
      detailState.value = loaded ? "idle" : "failed";
    } catch {
      if (request === detailRequest) detailState.value = "failed";
    }
  },
  { immediate: true },
);

function time(iso: string): string {
  try {
    return new Intl.DateTimeFormat(locale.value, { timeStyle: "short" }).format(new Date(iso));
  } catch {
    return "";
  }
}

function kind(visit: QueueVisit): string {
  if (visit.path === "referral") return t("incoming.kind.referral");
  return t(`incoming.kind.${visit.visitType === "followup" ? "followup" : "first"}`);
}

/** "a 001" and "A-001" are the same visit number. */
function plain(text: string): string {
  return text.replace(/[\s-]/g, "").toUpperCase();
}

function showFound(visit: QueueVisit) {
  selectedId.value = visit.visitId;
  scanMessage.value = t("incoming.scan.found", { number: visit.visitNumber });
  code.value = "";
}

/**
 * A handheld scanner types the slip's code and presses Enter, like a keyboard.
 * Staff may also type the visit number of someone in today's list.
 */
async function openScanned() {
  const token = code.value.trim();
  if (!token) return;
  const listed = props.visits.find((visit) => plain(visit.visitNumber) === plain(token));
  if (listed) {
    showFound(listed);
    return;
  }
  // Slip codes are long; anything shorter was a number that is not in today's list.
  if (token.length < 16) {
    scanMessage.value = t("incoming.scan.notFound");
    return;
  }
  scanMessage.value = t("incoming.scan.searching");
  try {
    const visit = await fetchVisitByToken(token);
    if (visit) {
      scanned.value = visit;
      showFound(visit);
    } else {
      scanMessage.value = t("incoming.scan.notFound");
    }
  } catch {
    scanMessage.value = t("incoming.scan.failed");
  }
}

const TONE: Record<VisitStatus, string> = {
  waiting: "border-amber-300 bg-amber-50 text-amber-900",
  called: "border-cyan-300 bg-cyan-50 text-cyan-900",
  in_consultation: "border-violet-300 bg-violet-50 text-violet-900",
  done: "border-slate-200 bg-slate-50 text-slate-600",
};
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col gap-3" aria-labelledby="incoming-title" data-testid="incoming-view">
    <header class="flex shrink-0 flex-wrap items-end justify-between gap-3">
      <div>
        <h1 id="incoming-title" class="m-0 text-xl font-bold tracking-tight text-slate-900">{{ t("incoming.title") }}</h1>
        <p class="m-0 mt-0.5 text-sm text-slate-600">{{ t("incoming.subtitle") }}</p>
      </div>
      <form class="flex w-full max-w-md items-end gap-2" @submit.prevent="openScanned">
        <label class="block flex-1 text-xs font-bold text-slate-700">
          {{ t("incoming.scan.label") }}
          <input v-model="code" type="text" autocomplete="off" spellcheck="false" class="mt-1 min-h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" :placeholder="t('incoming.scan.placeholder')" data-testid="incoming-scan" />
        </label>
        <button type="submit" class="min-h-10 rounded-md bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" data-testid="incoming-scan-open">
          {{ t("incoming.scan.open") }}
        </button>
      </form>
      <p v-if="scanMessage" class="m-0 basis-full text-sm font-medium text-slate-700" role="status" data-testid="incoming-scan-message">{{ scanMessage }}</p>
    </header>

    <div v-if="state === 'loading'" class="max-w-xl rounded-xl border border-slate-200 bg-white p-4" data-testid="incoming-loading">
      <SkeletonLines :lines="4" :label="t('incoming.loading')" />
    </div>
    <div v-else-if="state === 'unavailable'" class="m-auto max-w-md rounded-xl border border-rose-200 bg-rose-50 p-6 text-center" role="alert" data-testid="incoming-unavailable">
      <p class="m-0 text-base font-semibold text-rose-900">{{ t("incoming.unavailable") }}</p>
      <button type="button" class="mt-3 min-h-10 rounded-md bg-rose-900 px-3 text-sm font-bold text-white" data-testid="incoming-retry" @click="emit('retry')">
        {{ t("incoming.retry") }}
      </button>
    </div>
    <p v-else-if="visits.length === 0 && !scanned" class="m-auto max-w-md rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-base leading-7 text-slate-600" data-testid="incoming-empty">
      {{ t("incoming.empty") }}
    </p>

    <div v-else class="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(20rem,28rem)_minmax(0,1fr)]">
      <ul class="m-0 flex min-h-0 list-none flex-col gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2" :aria-label="t('incoming.listLabel')" data-testid="incoming-list">
        <li v-for="visit in visits" :key="visit.visitId">
          <button type="button" class="flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" :class="selected?.visitId === visit.visitId ? 'border-cyan-700 bg-cyan-50' : 'border-transparent hover:bg-slate-50'" data-testid="incoming-item" @click="selectedId = visit.visitId">
            <span class="w-20 shrink-0 text-2xl font-black tabular-nums text-slate-900">{{ visit.visitNumber }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-bold text-slate-900">{{ visit.displayName || t("incoming.noName") }}</span>
              <span class="block text-xs text-slate-600">{{ time(visit.createdAt) }} · {{ kind(visit) }}</span>
            </span>
            <span class="shrink-0 rounded-md border px-2 py-0.5 text-xs font-bold" :class="TONE[visit.status]">{{ t(`incoming.status.${visit.status}`) }}</span>
          </button>
        </li>
      </ul>

      <article v-if="selected" class="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4" data-testid="incoming-detail">
        <div class="flex flex-wrap items-center gap-3">
          <p class="m-0 text-5xl font-black leading-none tabular-nums text-cyan-900">{{ selected.visitNumber }}</p>
          <div class="min-w-0 flex-1">
            <p class="m-0 text-lg font-bold text-slate-900">{{ detail ? [detail.familyName, detail.givenName].filter(Boolean).join(" ") || t("incoming.noName") : selected.displayName || t("incoming.noName") }}</p>
            <p class="m-0 text-sm text-slate-600">{{ time(selected.createdAt) }} · {{ kind(selected) }}</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2" role="group" :aria-label="t('incoming.statusLabel')">
          <button v-for="status in VISIT_STATUSES" :key="status" type="button" class="min-h-10 rounded-md border px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800" :class="selected.status === status ? 'border-cyan-800 bg-cyan-900 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'" :aria-pressed="selected.status === status" :data-testid="`incoming-set-${status}`" @click="emit('status', selected.visitId, status)">
            {{ t(`incoming.status.${status}`) }}
          </button>
        </div>
        <div v-if="detailState === 'loading'" data-testid="incoming-detail-loading">
          <SkeletonLines :lines="3" :label="t('incoming.detail.loading')" />
        </div>
        <p v-else-if="detailState === 'failed'" class="m-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-900" role="alert" data-testid="incoming-detail-failed">
          {{ t("incoming.detail.failed") }}
        </p>
        <dl v-else-if="detail" class="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm" data-testid="incoming-detail-fields">
          <dt class="text-slate-500">{{ t("incoming.detail.problem") }}</dt>
          <dd class="m-0 whitespace-pre-wrap break-words text-base text-slate-900">{{ detail.problem }}</dd>
          <dt class="text-slate-500">{{ t("incoming.detail.birthDate") }}</dt>
          <dd class="m-0">{{ detail.birthDate || "—" }}</dd>
          <dt class="text-slate-500">{{ t("incoming.detail.document") }}</dt>
          <dd class="m-0">{{ detail.documentMasked ? `${t(`kiosk.identity.types.${detail.documentType}`)} ${detail.documentMasked}` : t("kiosk.identity.types.not_provided") }}</dd>
          <template v-if="detail.documentAnswer">
            <dt class="text-slate-500">{{ t("kiosk.review.document") }}</dt>
            <dd class="m-0">{{ t(`kiosk.document.${detail.documentAnswer}`) }}</dd>
          </template>
          <template v-if="detail.imagingAnswer">
            <dt class="text-slate-500">{{ t("kiosk.review.imaging") }}</dt>
            <dd class="m-0">{{ t(`kiosk.imaging.${detail.imagingAnswer}`) }}</dd>
          </template>
        </dl>
        <p class="m-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{{ t("incoming.detail.notice") }}</p>
      </article>
    </div>
  </section>
</template>

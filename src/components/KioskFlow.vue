<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { persistLocale, type AppLocale } from "../i18n";
import {
  emptyAnswers,
  nextStep,
  previousStep,
  progressFor,
  stepIsAnswered,
  withPath,
  withVisitType,
  type KioskStepId,
} from "../services/kioskFlow";
import { printReport } from "../services/reportExport";
import { switchSurfaceMode } from "../services/surfaceMode";
import { createVisit, type IssuedVisit } from "../services/visits";
import KioskStaffExit from "./KioskStaffExit.vue";
import KioskChoiceCard from "./kiosk/KioskChoiceCard.vue";
import KioskIdentityStep from "./kiosk/KioskIdentityStep.vue";
import KioskVisitSlip from "./kiosk/KioskVisitSlip.vue";
import KioskPhotoDialog from "./kiosk/KioskPhotoDialog.vue";
import KioskReview from "./kiosk/KioskReview.vue";
import KioskVoiceField from "./kiosk/KioskVoiceField.vue";
import KioskWelcomeArt from "./kiosk/KioskWelcomeArt.vue";
import CornerControls from "./shell/CornerControls.vue";
import SpinnerLabel from "./ui/SpinnerLabel.vue";

/**
 * Patient kiosk: one question per screen, the same Back / Continue bar on
 * every step, and a review before finishing. Nothing is sent from here;
 * the closing screen sends the patient to the desk.
 */
const { t, locale } = useI18n();
const answers = ref(emptyAnswers());
const step = ref<KioskStepId>("path");
const helpOpen = ref(false);
const photoOpen = ref(false);
const photoPreview = ref("");
const fileInput = ref<HTMLInputElement | null>(null);

const progress = computed(() => progressFor(step.value, answers.value));
const canContinue = computed(() => stepIsAnswered(step.value, answers.value));
const speechLanguage = computed(() => (locale.value === "zh-CN" ? "zh-CN" : "en"));

const ICONS = {
  hospital: "M4 21V7l8-4 8 4v14M9 21v-6h6v6M12 8v4M10 10h4",
  referral: "M4 6h10v14H4zM14 10h6v10h-6M7 10h4M7 14h4M17 14h.01",
  first: "M12 5v14M5 12h14",
  followup: "M4 12a8 8 0 1 0 3-6.2M4 4v5h5",
  photo: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
  none: "M6 6l12 12M18 6L6 18",
  yes: "M5 12l5 5 9-10",
  unsure: "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01",
};

function setLocale(next: "en" | "zh-CN") {
  locale.value = next as AppLocale;
  persistLocale(next as AppLocale);
}

const issued = ref<IssuedVisit | null>(null);
const submitting = ref(false);
const submitFailed = ref(false);

/** Confirm issues today's visit number; a failure still sends the patient to the desk. */
async function confirmVisit() {
  if (submitting.value) return;
  submitting.value = true;
  submitFailed.value = false;
  try {
    issued.value = await createVisit(answers.value, speechLanguage.value);
    step.value = "done";
  } catch {
    submitFailed.value = true;
  } finally {
    submitting.value = false;
  }
}

function goNext() {
  if (step.value === "review") {
    void confirmVisit();
    return;
  }
  step.value = nextStep(step.value, answers.value);
}

const printing = ref(false);
async function printSlip() {
  printing.value = true;
  try {
    await printReport();
  } catch {
    // The number stays on screen; staff can read it out.
  } finally {
    printing.value = false;
  }
}

function goBack() {
  step.value = previousStep(step.value, answers.value);
}

/** A choice is the answer and the action: select it and move on. */
function choose(update: () => void) {
  update();
  goNext();
}

function setDocument(kind: "photo" | "upload" | "none", name = "", preview = "") {
  answers.value = { ...answers.value, document: kind, documentName: name };
  photoPreview.value = preview;
}

function onPhoto(dataUrl: string) {
  photoOpen.value = false;
  setDocument("photo", t("kiosk.document.photoName"), dataUrl);
}

function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) setDocument("upload", file.name);
}

/** Show at once that the exit worked; the switch itself happens right after. */
const leaving = ref(false);
function leaveKiosk() {
  if (leaving.value) return;
  leaving.value = true;
  setTimeout(() => switchSurfaceMode("workspace"), 60);
}

function startOver() {
  answers.value = emptyAnswers();
  issued.value = null;
  submitFailed.value = false;
  photoPreview.value = "";
  helpOpen.value = false;
  step.value = "path";
}

// A finished kiosk clears itself for the next patient.
const RESET_SECONDS = 45;
const resetIn = ref(RESET_SECONDS);
let resetTimer: ReturnType<typeof setInterval> | undefined;
function stopResetTimer() {
  if (resetTimer !== undefined) clearInterval(resetTimer);
  resetTimer = undefined;
}
watch(step, (current) => {
  stopResetTimer();
  if (current !== "done") return;
  resetIn.value = RESET_SECONDS;
  resetTimer = setInterval(() => {
    resetIn.value -= 1;
    if (resetIn.value <= 0) startOver();
  }, 1000);
});
onBeforeUnmount(stopResetTimer);

const BAR_BUTTON =
  "min-h-16 min-w-40 rounded-2xl px-8 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:opacity-40";
</script>

<template>
  <div class="flex h-dvh flex-col bg-slate-50 text-slate-900" data-testid="kiosk">
    <header class="flex shrink-0 flex-wrap items-center gap-4 px-6 pt-5">
      <div class="flex items-center gap-2" data-testid="kiosk-corner">
        <KioskStaffExit @exit="leaveKiosk" />
        <CornerControls size="kiosk" :locale="locale" @set-locale="setLocale" @help="helpOpen = !helpOpen" />
      </div>
      <p
        v-if="step !== 'done'"
        class="m-0 ml-auto rounded-full bg-white px-5 py-2.5 text-lg font-bold text-cyan-900 shadow-sm"
        data-testid="kiosk-progress"
      >
        {{ t("kiosk.progress", progress) }}
      </p>
      <p v-if="helpOpen" class="m-0 basis-full rounded-2xl border border-cyan-200 bg-cyan-50 px-5 py-4 text-lg leading-8 text-cyan-950" role="status" data-testid="kiosk-help">
        {{ t("kioskHelp.body") }}
      </p>
    </header>

    <main class="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-4 short:py-2">
      <div class="m-auto w-full max-w-6xl">
        <div v-if="step === 'path'" class="mb-2 flex items-end justify-between gap-8">
          <div class="min-w-0">
            <p class="m-0 mb-2 text-xl font-semibold text-cyan-900">{{ t("kiosk.welcome") }}</p>
            <h1 class="m-0 text-4xl font-bold leading-tight tracking-tight short:text-3xl" data-testid="kiosk-question">
              {{ t("kiosk.path.question") }}
            </h1>
            <p class="m-0 mt-2 text-xl leading-8 text-slate-600">{{ t("kiosk.path.help") }}</p>
          </div>
          <KioskWelcomeArt class="hidden md:flex short:hidden" />
        </div>
        <h1 v-if="step !== 'done' && step !== 'path'" class="m-0 text-4xl font-bold leading-tight tracking-tight short:text-3xl" data-testid="kiosk-question">
          {{ t(`kiosk.${step}.question`) }}
        </h1>
        <p v-if="step !== 'done' && step !== 'path'" class="m-0 mt-2 text-xl leading-8 text-slate-600">{{ t(`kiosk.${step}.help`) }}</p>

        <div v-if="step === 'path'" class="mt-4 grid gap-5 md:grid-cols-2">
          <KioskChoiceCard :title="t('kiosk.path.hospital')" :description="t('kiosk.path.hospitalHelp')" :icon="ICONS.hospital" :selected="answers.path === 'hospital'" data-testid="kiosk-path-hospital" @choose="choose(() => (answers = withPath(answers, 'hospital')))" />
          <KioskChoiceCard :title="t('kiosk.path.referral')" :description="t('kiosk.path.referralHelp')" :icon="ICONS.referral" :selected="answers.path === 'referral'" data-testid="kiosk-path-referral" @choose="choose(() => (answers = withPath(answers, 'referral')))" />
        </div>

        <div v-else-if="step === 'visitType'" class="mt-8 grid gap-5 md:grid-cols-2">
          <KioskChoiceCard :title="t('kiosk.visitType.first')" :description="t('kiosk.visitType.firstHelp')" :icon="ICONS.first" :selected="answers.visitType === 'first'" data-testid="kiosk-visit-first" @choose="choose(() => (answers = withVisitType(answers, 'first')))" />
          <KioskChoiceCard :title="t('kiosk.visitType.followup')" :description="t('kiosk.visitType.followupHelp')" :icon="ICONS.followup" :selected="answers.visitType === 'followup'" data-testid="kiosk-visit-followup" @choose="choose(() => (answers = withVisitType(answers, 'followup')))" />
        </div>

        <div v-else-if="step === 'problem'" class="mt-8">
          <KioskVoiceField v-model="answers.problem" :label="t('kiosk.problem.label')" :placeholder="t('kiosk.problem.placeholder')" :language="speechLanguage" />
        </div>

        <div v-else-if="step === 'document'" class="mt-8 grid gap-5">
          <KioskChoiceCard :title="t('kiosk.document.photo')" :description="t('kiosk.document.photoHelp')" :icon="ICONS.photo" :selected="answers.document === 'photo'" data-testid="kiosk-doc-photo" @choose="photoOpen = true" />
          <KioskChoiceCard :title="t('kiosk.document.upload')" :description="t('kiosk.document.uploadHelp')" :icon="ICONS.upload" :selected="answers.document === 'upload'" data-testid="kiosk-doc-upload" @choose="fileInput?.click()" />
          <KioskChoiceCard :title="t('kiosk.document.none')" :icon="ICONS.none" :selected="answers.document === 'none'" data-testid="kiosk-doc-none" @choose="choose(() => setDocument('none'))" />
          <input ref="fileInput" type="file" accept="image/*,application/pdf" class="sr-only" tabindex="-1" :aria-label="t('kiosk.document.upload')" data-testid="kiosk-doc-file" @change="onFile" />
          <p v-if="answers.documentName" class="m-0 flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-xl font-semibold text-emerald-900" role="status" data-testid="kiosk-doc-added">
            <img v-if="photoPreview" :src="photoPreview" :alt="t('kiosk.document.photoName')" class="h-20 w-auto rounded-lg" />
            {{ t("kiosk.document.added", { name: answers.documentName }) }}
          </p>
        </div>

        <div v-else-if="step === 'imaging'" class="mt-8 grid gap-5 md:grid-cols-3">
          <KioskChoiceCard :title="t('kiosk.imaging.yes')" :icon="ICONS.yes" :selected="answers.imaging === 'yes'" data-testid="kiosk-imaging-yes" @choose="choose(() => (answers.imaging = 'yes'))" />
          <KioskChoiceCard :title="t('kiosk.imaging.no')" :icon="ICONS.none" :selected="answers.imaging === 'no'" data-testid="kiosk-imaging-no" @choose="choose(() => (answers.imaging = 'no'))" />
          <KioskChoiceCard :title="t('kiosk.imaging.unsure')" :icon="ICONS.unsure" :selected="answers.imaging === 'unsure'" data-testid="kiosk-imaging-unsure" @choose="choose(() => (answers.imaging = 'unsure'))" />
        </div>

        <KioskIdentityStep v-else-if="step === 'identity'" class="mt-4" :answers="answers" @update="answers = { ...answers, ...$event }" />

        <div v-else-if="step === 'review'" class="mt-4">
          <KioskReview :answers="answers" @edit="step = $event" />
          <p v-if="submitting" class="mt-4 mb-0 rounded-2xl bg-slate-100 px-5 py-4 text-xl font-semibold text-slate-800" data-testid="kiosk-submitting">
            <SpinnerLabel :label="t('kiosk.review.submitting')" />
          </p>
          <p v-else-if="submitFailed" class="mt-4 mb-0 rounded-2xl border border-rose-300 bg-rose-50 px-5 py-4 text-xl font-semibold text-rose-900" role="alert" data-testid="kiosk-submit-failed">
            {{ t("kiosk.review.failed") }}
          </p>
        </div>

        <div v-else class="grid items-center gap-8 md:grid-cols-2" data-testid="kiosk-done">
          <div class="text-center md:text-left">
            <span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-hidden="true">
              <svg class="h-10 w-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path :d="ICONS.yes" /></svg>
            </span>
            <h1 class="m-0 mt-3 text-3xl font-bold tracking-tight">{{ t("kiosk.done.title") }}</h1>
            <template v-if="issued">
              <p class="m-0 mt-4 text-xl font-semibold text-slate-600">{{ t("kiosk.done.yourNumber") }}</p>
              <p class="m-0 text-8xl font-black leading-none tracking-tight text-cyan-900" data-testid="kiosk-visit-number">{{ issued.visitNumber }}</p>
              <p class="mt-4 mb-0 text-2xl leading-9 text-slate-700">{{ t("kiosk.done.body") }}</p>
              <button type="button" class="mt-5 min-h-16 rounded-2xl border-2 border-cyan-800 bg-white px-8 text-xl font-bold text-cyan-900 hover:bg-cyan-50 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:opacity-60" :disabled="printing" data-testid="kiosk-print-slip" @click="printSlip">
                {{ printing ? t("kiosk.done.printing") : t("kiosk.done.printSlip") }}
              </button>
            </template>
            <p class="mt-5 mb-0 text-lg text-slate-500" role="status">{{ t("kiosk.done.reset", { seconds: resetIn }) }}</p>
          </div>
          <KioskVisitSlip v-if="issued" class="mx-auto" :visit="issued" :path="answers.path" :visit-type="answers.visitType" />
        </div>
      </div>
    </main>

    <footer class="shrink-0 border-t border-slate-200 bg-white px-6 py-4">
      <div class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
        <button v-if="step !== 'done'" type="button" :class="[BAR_BUTTON, 'border-2 border-slate-300 bg-white text-slate-800 hover:bg-slate-50']" :disabled="step === 'path'" data-testid="kiosk-back" @click="goBack">
          {{ t("kiosk.back") }}
        </button>
        <span v-else />
        <button v-if="step === 'done'" type="button" :class="[BAR_BUTTON, 'bg-cyan-900 text-white hover:bg-cyan-950']" data-testid="kiosk-start-over" @click="startOver">
          {{ t("kiosk.startOver") }}
        </button>
        <button v-else type="button" :class="[BAR_BUTTON, 'bg-cyan-900 text-white hover:bg-cyan-950']" :disabled="!canContinue || submitting" data-testid="kiosk-continue" @click="goNext">
          {{ step === "review" ? t("kiosk.confirm") : t("kiosk.continue") }}
        </button>
      </div>
      <p class="mx-auto mt-3 mb-0 w-full max-w-6xl text-center text-sm leading-5 text-slate-500" data-testid="kiosk-notice">
        {{ t("kiosk.notice") }}
      </p>
    </footer>

    <div
      v-if="leaving"
      class="fixed inset-0 z-50 flex items-center justify-center bg-white text-2xl font-bold text-slate-800"
      data-testid="kiosk-leaving"
    >
      <SpinnerLabel :label="t('kioskExit.leaving')" />
    </div>
    <KioskPhotoDialog :open="photoOpen" @close="photoOpen = false" @captured="onPhoto" />
  </div>
</template>

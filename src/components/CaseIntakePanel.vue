<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  CaseIntakeError,
  submitCaseIntake,
  type CaseImageInput,
  type CasePdfInput,
} from "../services/caseIntake";
import {
  fetchOnDutyRoster,
  requestTriageSuggestion,
  type OnDutyDepartment,
  type OnDutyDoctor,
  type TriageDepartment,
} from "../services/referrals";

type IntakeState = "idle" | "loading" | "accepted" | "error";
type ImagingAnswer = "yes" | "no" | null;
type ReferralState = "idle" | "loading" | "loaded" | "error";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg"];

const emit = defineEmits<{
  "case-ready": [
    payload: {
      hasImaging: boolean;
      reportText: string;
      image: CaseImageInput | null;
    },
  ];
}>();

const { t } = useI18n();

const open = ref(false);
const reportText = ref("");
const hasImaging = ref<ImagingAnswer>(null);
const image = ref<CaseImageInput | null>(null);
const previewUrl = ref("");
const imageError = ref("");
const reportPdf = ref<CasePdfInput | null>(null);
const pdfError = ref("");
const state = ref<IntakeState>("idle");
const errorCode = ref("");
const referralState = ref<ReferralState>("idle");
const referralDepartment = ref<TriageDepartment | null>(null);
const referralUrgent = ref(false);
const referralMatchedTerms = ref<string[]>([]);
const referralDepartments = ref<OnDutyDepartment[]>([]);

const hasContent = computed(
  () =>
    reportText.value.trim().length > 0 ||
    image.value !== null ||
    reportPdf.value !== null,
);
const imagingReady = computed(
  () =>
    hasImaging.value === "no" ||
    (hasImaging.value === "yes" && image.value !== null),
);
const canSubmit = computed(
  () =>
    hasImaging.value !== null &&
    hasContent.value &&
    imagingReady.value &&
    state.value !== "loading",
);

function toggle() {
  open.value = !open.value;
  if (!open.value) {
    state.value = state.value === "accepted" ? "accepted" : "idle";
  }
}

function setHasImaging(value: "yes" | "no") {
  hasImaging.value = value;
  if (value === "no") {
    image.value = null;
    previewUrl.value = "";
    imageError.value = "";
  }
}

function readFile(file: File) {
  imageError.value = "";
  if (!ALLOWED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
    image.value = null;
    previewUrl.value = "";
    imageError.value = t("intake.invalidImage");
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => {
    imageError.value = t("intake.invalidImage");
  };
  reader.onload = () => {
    const result = typeof reader.result === "string" ? reader.result : "";
    const comma = result.indexOf(",");
    const base64 = comma >= 0 ? result.slice(comma + 1) : "";
    if (!base64) {
      imageError.value = t("intake.invalidImage");
      return;
    }
    image.value = {
      mimeType: file.type,
      dataBase64: base64,
      fileName: file.name,
    };
    previewUrl.value = result;
  };
  reader.readAsDataURL(file);
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    readFile(file);
  }
}

function onDrop(event: DragEvent) {
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    readFile(file);
  }
}

function readPdf(file: File) {
  pdfError.value = "";
  if (file.type !== "application/pdf" || file.size > MAX_PDF_BYTES) {
    reportPdf.value = null;
    pdfError.value = t("intake.invalidPdf");
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => {
    pdfError.value = t("intake.invalidPdf");
  };
  reader.onload = () => {
    const result = typeof reader.result === "string" ? reader.result : "";
    const comma = result.indexOf(",");
    const base64 = comma >= 0 ? result.slice(comma + 1) : "";
    if (!base64) {
      pdfError.value = t("intake.invalidPdf");
      return;
    }
    reportPdf.value = { dataBase64: base64, fileName: file.name };
  };
  reader.readAsDataURL(file);
}

function onPdfChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    readPdf(file);
  }
}

async function submit() {
  if (!canSubmit.value) {
    return;
  }
  state.value = "loading";
  errorCode.value = "";
  try {
    const result = await submitCaseIntake({
      reportText: reportText.value.trim(),
      hasImaging: hasImaging.value === "yes",
      image:
        hasImaging.value === "yes" ? (image.value ?? undefined) : undefined,
      reportPdf: reportPdf.value ?? undefined,
    });
    state.value = "accepted";
    emit("case-ready", {
      hasImaging: result.has_imaging,
      reportText: reportText.value.trim(),
      image: result.has_imaging ? image.value : null,
    });
  } catch (error) {
    state.value = "error";
    errorCode.value =
      error instanceof CaseIntakeError ? error.code : "case_service_unreachable";
  }
}

function errorMessage(): string {
  if (errorCode.value === "case_service_invalid_response") {
    return t("intake.invalidResponse");
  }
  if (errorCode.value === "case_request_rejected") {
    return t("intake.requestRejected");
  }
  return t("intake.connectionError");
}

async function loadReferral() {
  if (referralState.value === "loading") {
    return;
  }
  referralState.value = "loading";
  try {
    const suggestion = await requestTriageSuggestion(reportText.value.trim());
    const roster = await fetchOnDutyRoster();
    referralDepartment.value = suggestion.department;
    referralUrgent.value = suggestion.urgent;
    referralMatchedTerms.value = suggestion.matched_terms;
    const departmentId = suggestion.department?.id;
    referralDepartments.value = departmentId
      ? roster.departments.filter((department) => department.id === departmentId)
      : roster.departments;
    referralState.value = "loaded";
  } catch {
    referralState.value = "error";
  }
}

function doctorLine(doctor: OnDutyDoctor): string {
  return [
    doctor.name,
    doctor.title,
    doctor.room ? t("referral.room", { room: doctor.room }) : "",
    doctor.hours,
  ]
    .filter((part) => part.length > 0)
    .join(" · ");
}
</script>

<template>
  <section
    class="shrink-0 rounded-xl border border-slate-200 border-t-[3px] border-t-cyan-800 bg-white p-3 shadow-sm sm:p-4"
    :aria-label="t('intake.aria')"
  >
    <button
      type="button"
      class="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg bg-cyan-900 px-3 text-left text-sm font-bold text-white hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      data-testid="case-intake-toggle"
      :aria-expanded="open"
      aria-controls="case-intake-form"
      @click="toggle"
    >
      <span>{{ open ? t("intake.close") : t("intake.open") }}</span>
      <span aria-hidden="true">{{ open ? "−" : "+" }}</span>
    </button>

    <div v-if="open" id="case-intake-form" class="mt-3">
      <p class="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs font-bold leading-5 text-amber-900">
        {{ t("intake.demoWarning") }}
      </p>

      <label for="case-report" class="mb-1 block text-xs font-bold text-slate-700">
        {{ t("intake.reportLabel") }}
      </label>
      <textarea
        id="case-report"
        v-model="reportText"
        rows="4"
        class="mb-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        :placeholder="t('intake.reportPlaceholder')"
        maxlength="8000"
      />

      <label for="case-pdf" class="mb-1 block text-xs font-bold text-slate-700">
        {{ t("intake.pdfLabel") }}
      </label>
      <input
        id="case-pdf"
        type="file"
        accept="application/pdf"
        class="mb-1 block w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-slate-100 file:px-2 file:py-1.5 file:text-xs file:font-bold file:text-slate-700"
        data-testid="case-pdf-input"
        @change="onPdfChange"
      />
      <p class="mb-2 mt-0 text-[0.7rem] leading-4 text-slate-500">
        {{ t("intake.pdfHint") }}
      </p>
      <p v-if="reportPdf" class="mb-2 mt-0 text-[0.7rem] leading-4 text-slate-600">
        {{ t("intake.selectedPdf", { name: reportPdf.fileName ?? "" }) }}
      </p>
      <p v-if="pdfError" class="mb-2 mt-0 text-[0.7rem] leading-4 text-red-700" role="alert">
        {{ pdfError }}
      </p>

      <fieldset class="mb-2">
        <legend class="mb-1 text-xs font-bold text-slate-700">
          {{ t("intake.imagingQuestion") }}
        </legend>
        <div class="flex gap-2">
          <label class="flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50">
            <input
              type="radio"
              name="has-imaging"
              value="yes"
              class="sr-only"
              :checked="hasImaging === 'yes'"
              @change="setHasImaging('yes')"
            />
            {{ t("intake.yes") }}
          </label>
          <label class="flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50">
            <input
              type="radio"
              name="has-imaging"
              value="no"
              class="sr-only"
              :checked="hasImaging === 'no'"
              @change="setHasImaging('no')"
            />
            {{ t("intake.no") }}
          </label>
        </div>
      </fieldset>

      <div v-if="hasImaging === 'yes'" class="mb-2">
        <details class="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
          <summary class="cursor-pointer text-xs font-bold text-cyan-900">
            {{ t("intake.wechatHelp") }}
          </summary>
          <ol class="mb-1 mt-1 list-decimal space-y-0.5 pl-4 text-[0.7rem] leading-4 text-slate-600">
            <li>{{ t("intake.wechatStep1") }}</li>
            <li>{{ t("intake.wechatStep2") }}</li>
            <li>{{ t("intake.wechatStep3") }}</li>
          </ol>
          <p class="mb-0 text-[0.7rem] leading-4 text-slate-500">
            {{ t("intake.wechatLimit") }}
          </p>
        </details>

        <div
          class="mb-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-3 text-center text-[0.7rem] leading-4 text-slate-500"
          data-testid="case-dropzone"
          @dragover.prevent
          @drop.prevent="onDrop"
        >
          {{ t("intake.dropHint") }}
        </div>

        <label for="case-image" class="mb-1 block text-xs font-bold text-slate-700">
          {{ t("intake.uploadLabel") }}
        </label>
        <input
          id="case-image"
          type="file"
          accept="image/png,image/jpeg"
          class="block w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-slate-100 file:px-2 file:py-1.5 file:text-xs file:font-bold file:text-slate-700"
          data-testid="case-image-input"
          @change="onFileChange"
        />
        <p class="mb-0 mt-1 text-[0.7rem] leading-4 text-slate-500">
          {{ t("intake.uploadHint") }}
        </p>
        <p v-if="image" class="mb-0 mt-1 text-[0.7rem] leading-4 text-slate-600">
          {{ t("intake.selectedFile", { name: image.fileName ?? "" }) }}
        </p>
        <p v-if="imageError" class="mb-0 mt-1 text-[0.7rem] leading-4 text-red-700" role="alert">
          {{ imageError }}
        </p>
        <img
          v-if="previewUrl"
          :src="previewUrl"
          alt=""
          class="mt-2 max-h-32 w-auto rounded-lg border border-slate-200 object-contain"
        />
      </div>

      <p
        v-if="hasImaging === 'no'"
        class="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs leading-5 text-slate-600"
      >
        {{ t("intake.noImagingNote") }}
      </p>

      <button
        type="button"
        class="min-h-10 w-full rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="case-submit"
        :disabled="!canSubmit"
        @click="submit"
      >
        {{ state === "loading" ? t("intake.submitting") : t("intake.submit") }}
      </button>

      <p
        v-if="state === 'accepted'"
        class="mb-0 mt-2 text-xs leading-5 text-slate-600"
        role="status"
        aria-live="polite"
        data-testid="case-status"
      >
        {{ t("intake.accepted") }}
      </p>
      <p
        v-else-if="state === 'error'"
        class="mb-0 mt-2 text-xs leading-5 text-red-700"
        role="alert"
        data-testid="case-status"
      >
        {{ errorMessage() }}
      </p>

      <div
        v-if="state === 'accepted' && hasImaging === 'no'"
        class="mt-2"
        data-testid="referral-section"
      >
        <button
          type="button"
          class="min-h-9 w-full rounded-lg border border-cyan-700 bg-white px-3 text-xs font-bold text-cyan-900 hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="referral-button"
          :disabled="referralState === 'loading'"
          @click="loadReferral"
        >
          {{
            referralState === "loading"
              ? t("referral.loading")
              : t("referral.button")
          }}
        </button>

        <p
          v-if="referralState === 'error'"
          class="mb-0 mt-2 text-xs leading-5 text-red-700"
          role="alert"
        >
          {{ t("referral.error") }}
        </p>

        <div
          v-else-if="referralState === 'loaded'"
          class="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2"
        >
          <p
            v-if="referralUrgent"
            class="mb-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-bold leading-5 text-red-800"
            role="alert"
          >
            {{ t("referral.urgentNote") }}
          </p>
          <p
            v-else-if="referralDepartment"
            class="mb-1 text-xs font-bold leading-5 text-slate-700"
          >
            {{
              t("referral.suggestedDepartment", {
                department: referralDepartment.name,
              })
            }}
          </p>
          <p v-else class="mb-1 text-xs font-bold leading-5 text-slate-700">
            {{ t("referral.triageNote") }}
          </p>
          <p
            v-if="referralMatchedTerms.length > 0"
            class="mb-1 text-[0.7rem] leading-4 text-slate-500"
          >
            {{
              t("referral.matchedTerms", {
                terms: referralMatchedTerms.join("、"),
              })
            }}
          </p>
          <p
            v-if="referralDepartment"
            class="mb-1 text-[0.7rem] leading-4 text-slate-500"
          >
            {{ t("referral.ruleNote") }}
          </p>
          <p class="mb-1 text-xs font-bold text-slate-700">
            {{ t("referral.todayTitle") }}
          </p>
          <p
            v-if="referralDepartments.length === 0"
            class="mb-1 text-xs leading-5 text-slate-500"
          >
            {{ t("referral.empty") }}
          </p>
          <ul class="mb-1 space-y-1" data-testid="referral-departments">
            <li
              v-for="department in referralDepartments"
              :key="department.id"
              class="text-xs leading-5 text-slate-600"
            >
              <p class="mb-0 font-bold text-slate-700">{{ department.name }}</p>
              <ul class="mb-0 list-disc pl-4">
                <li
                  v-for="doctor in department.doctors"
                  :key="doctor.name + doctor.room"
                >
                  {{ doctorLine(doctor) }}
                </li>
              </ul>
            </li>
          </ul>
          <p class="mb-0 text-[0.7rem] leading-4 text-slate-500">
            {{ t("referral.demoNote") }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
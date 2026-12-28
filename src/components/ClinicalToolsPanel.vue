<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  ToolServiceError,
  requestDrugResponsePrediction,
  requestLesionSegmentation,
  type ToolAvailability,
} from "../services/clinicalTools";
import type { CaseImageInput } from "../services/caseIntake";

type ToolState = "idle" | "loading" | "unavailable" | "success" | "error";

const props = defineProps<{
  caseImage?: CaseImageInput | null;
}>();

const { t } = useI18n();

const segmentationState = ref<ToolState>("idle");
const segmentationReason = ref("");
const forecastState = ref<ToolState>("idle");
const forecastReason = ref("");

const drugsInput = ref("");
const horizonDays = ref(30);

const horizons = [7, 30, 90] as const;

const drugs = computed(() =>
  drugsInput.value
    .split(/[,，\n]/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .filter((value, index, list) => list.indexOf(value) === index)
    .slice(0, 8),
);

const canPredict = computed(
  () => drugs.value.length > 0 && forecastState.value !== "loading",
);

function applyResult(
  state: typeof segmentationState,
  reason: typeof segmentationReason,
  result: ToolAvailability,
) {
  if (result.available) {
    state.value = "success";
    reason.value = "";
    return;
  }
  state.value = "unavailable";
  reason.value = result.reason;
}

function applyError(
  state: typeof segmentationState,
  reason: typeof segmentationReason,
  error: unknown,
) {
  state.value = "error";
  reason.value =
    error instanceof ToolServiceError &&
    error.message === "tool_service_invalid_response"
      ? "invalid_response"
      : "unreachable";
}

function statusText(state: ToolState, reason: string): string {
  switch (state) {
    case "loading":
      return t("tools.running");
    case "unavailable":
      return `${t("tools.unavailable")} ${t("tools.reason", { reason })}`;
    case "success":
      return t("tools.success");
    case "error":
      return reason === "invalid_response"
        ? t("tools.invalidResponse")
        : t("tools.connectionError");
    default:
      return "";
  }
}

async function runSegmentation() {
  segmentationState.value = "loading";
  try {
    const result = await requestLesionSegmentation(
      props.caseImage
        ? {
            source: "upload",
            imageBase64: props.caseImage.dataBase64,
            mimeType: props.caseImage.mimeType,
          }
        : { source: "demo" },
    );
    applyResult(segmentationState, segmentationReason, result);
  } catch (error) {
    applyError(segmentationState, segmentationReason, error);
  }
}

async function runForecast() {
  if (!canPredict.value) {
    return;
  }
  forecastState.value = "loading";
  try {
    const result = await requestDrugResponsePrediction({
      drugs: drugs.value,
      horizonDays: horizonDays.value,
    });
    applyResult(forecastState, forecastReason, result);
  } catch (error) {
    applyError(forecastState, forecastReason, error);
  }
}
</script>

<template>
  <section
    class="min-w-0 rounded-xl border border-slate-200 border-t-[3px] border-t-cyan-800 bg-white p-3 shadow-sm sm:p-4"
    :aria-label="t('tools.aria')"
  >
    <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
      {{ t("tools.eyebrow") }}
    </p>
    <h2 class="mb-1 text-base font-bold tracking-tight text-slate-900">
      {{ t("tools.title") }}
    </h2>
    <p class="mb-3 text-xs leading-5 text-slate-500">{{ t("tools.demoOnly") }}</p>

    <section class="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-labelledby="segment-title">
      <h3 id="segment-title" class="mb-1 text-sm font-bold text-slate-900">
        {{ t("tools.segmentationTask") }}
      </h3>
      <p class="mb-2 text-xs leading-5 text-slate-600">
        {{ caseImage ? t("tools.segmentHintUploaded") : t("tools.segmentHint") }}
      </p>
      <button
        type="button"
        class="min-h-9 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="segment-lesion"
        :disabled="segmentationState === 'loading'"
        @click="runSegmentation"
      >
        {{ segmentationState === "loading" ? t("tools.running") : t("tools.segment") }}
      </button>
      <p
        v-if="segmentationState !== 'idle'"
        class="mb-0 mt-2 text-xs leading-5 text-slate-600"
        role="status"
        aria-live="polite"
        data-testid="segment-status"
      >
        {{ statusText(segmentationState, segmentationReason) }}
      </p>
    </section>

    <section class="rounded-lg border border-slate-200 bg-slate-50 p-3" aria-labelledby="forecast-title">
      <h3 id="forecast-title" class="mb-1 text-sm font-bold text-slate-900">
        {{ t("tools.forecastTask") }}
      </h3>
      <p class="mb-2 text-xs leading-5 text-slate-600">{{ t("tools.predictHint") }}</p>

      <label for="tool-drugs" class="mb-1 block text-xs font-bold text-slate-700">
        {{ t("tools.drugsLabel") }}
      </label>
      <input
        id="tool-drugs"
        v-model="drugsInput"
        type="text"
        class="mb-2 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        :placeholder="t('tools.drugsPlaceholder')"
        autocomplete="off"
      />

      <label for="tool-horizon" class="mb-1 block text-xs font-bold text-slate-700">
        {{ t("tools.horizonLabel") }}
      </label>
      <select
        id="tool-horizon"
        v-model.number="horizonDays"
        class="mb-2 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      >
        <option v-for="days in horizons" :key="days" :value="days">
          {{ t("tools.horizonDays", { days }) }}
        </option>
      </select>

      <button
        type="button"
        class="min-h-9 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="predict-response"
        :disabled="!canPredict"
        @click="runForecast"
      >
        {{ forecastState === "loading" ? t("tools.running") : t("tools.predict") }}
      </button>
      <p
        v-if="forecastState !== 'idle'"
        class="mb-0 mt-2 text-xs leading-5 text-slate-600"
        role="status"
        aria-live="polite"
        data-testid="forecast-status"
      >
        {{ statusText(forecastState, forecastReason) }}
      </p>
    </section>
  </section>
</template>
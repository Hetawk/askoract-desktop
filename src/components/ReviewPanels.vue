<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { cameraQualityLabel } from "../i18n";
import type { CameraQualityCue } from "../types/camera";

const props = defineProps<{
  cameraQualityCue?: CameraQualityCue | null;
}>();

const { t } = useI18n();

const usesCameraCue = computed(
  () => Boolean(props.cameraQualityCue?.suggestRecapture),
);

const recommendationLabel = computed(() =>
  usesCameraCue.value ? t("review.labelAskRecapture") : t("review.labelAsk"),
);

const recommendationTitle = computed(() =>
  usesCameraCue.value ? t("review.askRecapture") : t("review.askMissing"),
);

const recommendationBody = computed(() =>
  usesCameraCue.value ? t("review.bodyRecapture") : t("review.bodyMissing"),
);

const evidenceSource = computed(() =>
  usesCameraCue.value ? t("review.sourceCamera") : t("review.sourceFixture"),
);

const cueLabel = computed(() => {
  if (!props.cameraQualityCue) {
    return "";
  }
  return cameraQualityLabel(t, props.cameraQualityCue.level);
});
</script>

<template>
  <div class="grid min-w-0 grid-cols-1 gap-3 sm:gap-4">
    <section
      class="min-w-0 overflow-hidden rounded-xl border border-slate-200 border-t-[3px] border-t-cyan-800 bg-white p-3 shadow-sm sm:p-4"
      aria-labelledby="recommendation-title"
    >
      <div class="mb-3 flex min-w-0 items-start justify-between gap-2 sm:mb-4 sm:gap-3">
        <div class="min-w-0">
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            {{ t("review.outcome") }}
          </p>
          <h2 id="recommendation-title" class="truncate text-base font-bold tracking-tight text-slate-900">
            {{ t("review.recommendation") }}
          </h2>
        </div>
        <span class="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-extrabold tracking-wider text-emerald-900 sm:px-3 sm:text-sm">
          {{ recommendationLabel }}
        </span>
      </div>
      <h3 class="mb-1.5 text-base font-bold text-slate-800">{{ recommendationTitle }}</h3>
      <p class="mb-3 text-sm leading-6 text-slate-600 sm:mb-4">
        {{ recommendationBody }}
      </p>
      <div class="flex flex-wrap gap-2" :aria-label="t('review.labelsAria')">
        <span class="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900">{{ t("review.ask") }}</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">{{ t("review.commit") }}</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">{{ t("review.abstain") }}</span>
        <span class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">{{ t("review.escalate") }}</span>
      </div>
      <p class="mb-0 mt-3 text-xs text-slate-500 sm:mt-4">{{ t("review.labelsOnly") }}</p>
    </section>

    <section
      class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
      aria-labelledby="evidence-title"
    >
      <div class="mb-3 sm:mb-4">
        <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
          {{ t("review.context") }}
        </p>
        <h2 id="evidence-title" class="text-base font-bold tracking-tight text-slate-900">
          {{ t("review.evidenceTitle") }}
        </h2>
      </div>
      <dl class="min-w-0 divide-y divide-slate-100">
        <div class="flex min-w-0 justify-between gap-3 py-3 first:pt-0 sm:gap-4">
          <dt class="min-w-0 shrink text-sm text-slate-600">{{ t("review.referral") }}</dt>
          <dd class="m-0 min-w-0 break-words text-right text-sm font-semibold text-amber-800">{{ t("review.notSupplied") }}</dd>
        </div>
        <div class="flex min-w-0 justify-between gap-3 py-3 sm:gap-4">
          <dt class="min-w-0 shrink text-sm text-slate-600">{{ t("review.supporting") }}</dt>
          <dd class="m-0 min-w-0 break-words text-right text-sm font-semibold text-slate-700">{{ t("review.notIncluded") }}</dd>
        </div>
        <div class="flex min-w-0 justify-between gap-3 py-3 sm:gap-4">
          <dt class="min-w-0 shrink text-sm text-slate-600">{{ t("review.dataSource") }}</dt>
          <dd class="m-0 min-w-0 break-words text-right text-sm font-semibold text-slate-700">{{ evidenceSource }}</dd>
        </div>
        <div v-if="cameraQualityCue" class="flex min-w-0 justify-between gap-3 py-3 last:pb-0 sm:gap-4">
          <dt class="min-w-0 shrink text-sm text-slate-600">{{ t("review.cameraCue") }}</dt>
          <dd class="m-0 max-w-[60%] min-w-0 break-words text-right text-sm font-semibold text-amber-900">
            {{ cueLabel }}
          </dd>
        </div>
      </dl>
      <p class="mb-0 mt-3 text-xs text-slate-500 sm:mt-4">
        {{ t("review.cuesNote") }}
      </p>
    </section>
  </div>
</template>

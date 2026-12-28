<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { displayName, maskDocumentNumber } from "../../services/identityDocument";
import { stepsFor, type KioskAnswers, type KioskStepId } from "../../services/kioskFlow";

/** Everything the patient entered, each with its own Edit, before one Confirm. */
const props = defineProps<{ answers: KioskAnswers }>();
defineEmits<{ edit: [step: KioskStepId] }>();
const { t } = useI18n();

const rows = computed(() => {
  const a = props.answers;
  const value: Partial<Record<KioskStepId, string>> = {
    path: a.path ? t(`kiosk.path.${a.path}`) : "",
    visitType: a.visitType ? t(`kiosk.visitType.${a.visitType}`) : "",
    problem: a.problem.trim(),
    document:
      a.document === "none" || !a.document
        ? t("kiosk.document.none")
        : t("kiosk.document.added", { name: a.documentName }),
    imaging: a.imaging ? t(`kiosk.imaging.${a.imaging}`) : "",
    // Review shows the name and a masked document, never the full number.
    identity: [
      displayName(a.familyName, a.givenName),
      a.documentType && a.documentType !== "not_provided"
        ? `${t(`kiosk.identity.types.${a.documentType}`)} ${maskDocumentNumber(a.documentNumber)}`
        : t("kiosk.identity.types.not_provided"),
    ].join(" · "),
  };
  return stepsFor(a)
    .filter((step) => step !== "review" && step !== "done")
    .map((step) => ({ step, label: t(`kiosk.review.${step}`), value: value[step] ?? "" }));
});
</script>

<template>
  <dl class="m-0 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white" data-testid="kiosk-review">
    <div v-for="row in rows" :key="row.step" class="flex items-center gap-4 px-6 py-4">
      <div class="min-w-0 flex-1">
        <dt class="text-base font-semibold text-slate-500">{{ row.label }}</dt>
        <dd class="m-0 mt-0.5 whitespace-pre-wrap break-words text-xl leading-8 text-slate-900">{{ row.value }}</dd>
      </div>
      <button
        type="button"
        class="min-h-12 shrink-0 rounded-xl border-2 border-slate-300 bg-white px-5 text-lg font-bold text-cyan-900 hover:bg-slate-50 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
        :aria-label="t('kiosk.review.editAria', { item: row.label })"
        :data-testid="`kiosk-edit-${row.step}`"
        @click="$emit('edit', row.step)"
      >
        {{ t("kiosk.review.edit") }}
      </button>
    </div>
  </dl>
</template>

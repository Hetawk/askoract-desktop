<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { documentNumberIsValid, type DocumentType } from "../../services/identityDocument";
import type { KioskAnswers } from "../../services/kioskFlow";

/** Who the visit is for. Family name first; the document is optional. */
const props = defineProps<{ answers: KioskAnswers }>();
const emit = defineEmits<{ update: [patch: Partial<KioskAnswers>] }>();
const { t } = useI18n();

const TYPES: DocumentType[] = ["resident_id", "passport", "other", "not_provided"];
const needsNumber = computed(
  () => props.answers.documentType !== null && props.answers.documentType !== "not_provided",
);
const numberProblem = computed(
  () =>
    needsNumber.value &&
    props.answers.documentNumber.trim() !== "" &&
    !documentNumberIsValid(props.answers.documentType, props.answers.documentNumber),
);
const set = (patch: Partial<KioskAnswers>) => emit("update", patch);
const value = (event: Event) => (event.target as HTMLInputElement).value;
const FIELD =
  "mt-1 min-h-14 w-full rounded-2xl border-2 border-slate-300 bg-white px-4 text-xl text-slate-900 focus-visible:border-cyan-700 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700";
const LABEL = "block text-lg font-bold text-slate-900";
</script>

<template>
  <div class="grid gap-3" data-testid="kiosk-identity">
    <p class="m-0 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-2 text-base font-semibold text-amber-950" role="note" data-testid="kiosk-test-mode">
      {{ t("kiosk.identity.testMode") }}
    </p>
    <div class="grid gap-3 md:grid-cols-3">
      <label :class="LABEL">
        {{ t("kiosk.identity.familyName") }}
        <input :class="FIELD" type="text" autocomplete="off" :value="answers.familyName" data-testid="kiosk-family-name" @input="set({ familyName: value($event) })" />
      </label>
      <label :class="LABEL">
        {{ t("kiosk.identity.givenName") }}
        <input :class="FIELD" type="text" autocomplete="off" :value="answers.givenName" data-testid="kiosk-given-name" @input="set({ givenName: value($event) })" />
      </label>
      <label :class="LABEL">
        {{ t("kiosk.identity.birthDate") }}
        <input :class="FIELD" type="date" :value="answers.birthDate" data-testid="kiosk-birth-date" @input="set({ birthDate: value($event) })" />
      </label>
    </div>

    <fieldset class="m-0 border-0 p-0">
      <legend :class="LABEL">{{ t("kiosk.identity.documentType") }}</legend>
      <div class="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          v-for="type in TYPES"
          :key="type"
          type="button"
          class="min-h-14 rounded-2xl border-2 px-4 text-lg font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-cyan-700"
          :class="answers.documentType === type ? 'border-cyan-800 bg-cyan-900 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-cyan-600'"
          :aria-pressed="answers.documentType === type"
          :data-testid="`kiosk-doc-type-${type}`"
          @click="set({ documentType: type, documentNumber: type === 'not_provided' ? '' : answers.documentNumber })"
        >
          {{ t(`kiosk.identity.types.${type}`) }}
        </button>
      </div>
    </fieldset>

    <div v-if="needsNumber" class="grid gap-3 md:grid-cols-3">
      <label :class="[LABEL, 'md:col-span-2']">
        {{ t("kiosk.identity.documentNumber") }}
        <input
          :class="[FIELD, numberProblem ? 'border-rose-500' : '']"
          type="text"
          inputmode="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          :value="answers.documentNumber"
          :aria-invalid="numberProblem"
          data-testid="kiosk-document-number"
          @input="set({ documentNumber: value($event) })"
        />
      </label>
      <label v-if="answers.documentType !== 'resident_id'" :class="LABEL">
        {{ t("kiosk.identity.country") }}
        <input :class="FIELD" type="text" maxlength="3" autocomplete="off" autocapitalize="characters" :value="answers.documentCountry" data-testid="kiosk-document-country" @input="set({ documentCountry: value($event).toUpperCase() })" />
      </label>
      <p v-if="numberProblem" class="m-0 text-lg font-semibold text-rose-800 md:col-span-3" role="alert" data-testid="kiosk-document-problem">
        {{ t(`kiosk.identity.invalid.${answers.documentType}`) }}
      </p>
    </div>
    <p class="m-0 text-base leading-6 text-slate-600">{{ t("kiosk.identity.privacy") }}</p>
  </div>
</template>

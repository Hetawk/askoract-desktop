<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

const { t } = useI18n();
const open = ref(false);
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-white shadow-sm"
    data-testid="how-to-use"
  >
    <button
      class="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      :aria-expanded="open"
      data-testid="how-to-use-toggle"
      @click="open = !open"
    >
      <span>{{ t("guide.title") }}</span>
      <span class="text-xs font-semibold text-slate-500">
        {{ open ? t("guide.hide") : t("guide.show") }}
      </span>
    </button>
    <div
      v-if="open"
      class="space-y-2.5 border-t border-slate-100 px-3 py-3 text-xs leading-5 text-slate-600"
      data-testid="how-to-use-body"
    >
      <p class="m-0 font-medium text-slate-800">{{ t("guide.lead") }}</p>
      <ol class="m-0 list-decimal space-y-1.5 pl-4">
        <li>{{ t("guide.step1") }}</li>
        <li>{{ t("guide.step2") }}</li>
        <li>{{ t("guide.step3") }}</li>
        <li>{{ t("guide.step4") }}</li>
      </ol>
      <p class="m-0 text-slate-500">{{ t("guide.recommendOnly") }}</p>
    </div>
  </section>
</template>

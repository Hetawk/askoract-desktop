<script setup lang="ts">
import { useI18n } from "vue-i18n";
import HowToUseGuide from "./HowToUseGuide.vue";

const emit = defineEmits<{ replayTour: [] }>();
const { t } = useI18n();
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" aria-labelledby="help-title" data-testid="help-view">
    <h1 id="help-title" class="m-0 text-xl font-bold tracking-tight text-slate-900">{{ t("help.title") }}</h1>
    <div class="rounded-xl border border-slate-200 bg-white p-4">
      <h2 class="m-0 text-base font-bold text-slate-900">{{ t("help.tourTitle") }}</h2>
      <p class="m-0 mt-1 text-sm leading-6 text-slate-600">{{ t("help.tourBody") }}</p>
      <button
        type="button"
        class="mt-3 min-h-10 rounded-md bg-cyan-900 px-3 text-sm font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        data-testid="replay-tour"
        @click="emit('replayTour')"
      >
        {{ t("help.replayTour") }}
      </button>
    </div>
    <HowToUseGuide />
    <p class="m-0 text-sm leading-6 text-slate-600">{{ t("help.safety") }}</p>
  </section>
</template>

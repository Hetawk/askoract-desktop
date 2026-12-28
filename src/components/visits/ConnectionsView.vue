<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { fetchConnectors, type HandoffConnectorInfo } from "../../services/visits";
import SkeletonLines from "../ui/SkeletonLines.vue";

/** Where visit summaries can be sent. The hospital link is a placeholder. */
const { t } = useI18n();
const connectors = ref<HandoffConnectorInfo[] | null>(null);
const failed = ref(false);

async function load() {
  failed.value = false;
  connectors.value = null;
  try {
    connectors.value = await fetchConnectors();
  } catch {
    failed.value = true;
  }
}
onMounted(load);
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" aria-labelledby="connections-title" data-testid="connections-view">
    <div>
      <h1 id="connections-title" class="m-0 text-xl font-bold tracking-tight text-slate-900">{{ t("handoff.title") }}</h1>
      <p class="m-0 mt-0.5 text-sm text-slate-600">{{ t("handoff.subtitle") }}</p>
    </div>
    <div v-if="failed" class="max-w-xl rounded-xl border border-rose-200 bg-rose-50 p-4" role="alert">
      <p class="m-0 text-sm font-semibold text-rose-900">{{ t("handoff.failed") }}</p>
      <button type="button" class="mt-2 min-h-10 rounded-md bg-rose-900 px-3 text-sm font-bold text-white" @click="load">{{ t("incoming.retry") }}</button>
    </div>
    <div v-else-if="connectors === null" class="max-w-xl rounded-xl border border-slate-200 bg-white p-4">
      <SkeletonLines :lines="3" :label="t('connections.loading')" />
    </div>
    <ul v-else class="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
      <li v-for="connector in connectors" :key="connector.id" class="rounded-xl border border-slate-200 bg-white p-4" :data-testid="`connector-${connector.id}`">
        <div class="flex items-center justify-between gap-3">
          <h2 class="m-0 text-base font-bold text-slate-900">{{ t(`handoff.items.${connector.id}.name`) }}</h2>
          <span class="rounded-md border px-2 py-0.5 text-xs font-bold" :class="connector.connected ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-slate-100 text-slate-700'">
            {{ connector.connected ? t("handoff.connected") : t("handoff.notConnected") }}
          </span>
        </div>
        <p class="m-0 mt-1 text-sm leading-6 text-slate-600">{{ t(`handoff.items.${connector.id}.body`) }}</p>
        <template v-if="connector.needs.length > 0">
          <p class="m-0 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">{{ t("handoff.needs") }}</p>
          <ul class="m-0 mt-1 list-disc pl-5 text-sm text-slate-700">
            <li v-for="need in connector.needs" :key="need">{{ t(`handoff.need.${need}`) }}</li>
          </ul>
        </template>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  fetchEvidenceSources,
  type EvidenceRegistry,
  type EvidenceSourceGroup,
} from "../services/evidence";

type EvidenceState = "loading" | "loaded" | "error";

const { t } = useI18n();
const state = ref<EvidenceState>("loading");
const registry = ref<EvidenceRegistry | null>(null);

const GROUP_KEYS: Record<string, string> = {
  clinical_guidelines: "evidence.groups.clinical",
  medication: "evidence.groups.medication",
  datasets: "evidence.groups.datasets",
};

function groupLabel(group: EvidenceSourceGroup): string {
  const key = GROUP_KEYS[group.id];
  return key ? t(key) : group.label;
}

async function load() {
  state.value = "loading";
  try {
    registry.value = await fetchEvidenceSources();
    state.value = "loaded";
  } catch {
    state.value = "error";
  }
}

onMounted(load);
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3"
    :aria-label="t('evidence.aria')"
    data-testid="evidence-panel"
  >
    <div class="mb-1.5 shrink-0">
      <h2 class="mb-0.5 text-sm font-bold tracking-tight text-slate-900">
        {{ t("evidence.title") }}
      </h2>
      <p class="mb-0 text-[0.68rem] leading-4 text-slate-500">
        {{ t("evidence.subtitle") }}
      </p>
    </div>

    <p
      v-if="state === 'loading'"
      class="mb-0 text-xs leading-5 text-slate-500"
      role="status"
      aria-live="polite"
    >
      {{ t("evidence.loading") }}
    </p>
    <p
      v-else-if="state === 'error'"
      class="mb-0 text-xs leading-5 text-slate-600"
      role="alert"
    >
      {{ t("evidence.error") }}
    </p>

    <div v-else class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <p
        class="mb-2 inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[0.65rem] font-bold text-amber-900"
        role="status"
        data-testid="evidence-availability"
      >
        {{
          registry?.available
            ? t("evidence.ready")
            : t("evidence.notConfigured")
        }}
      </p>

      <section
        v-for="group in registry?.groups ?? []"
        :key="group.id"
        class="mb-2.5 last:mb-0"
        :aria-label="groupLabel(group)"
      >
        <h3 class="mb-1 text-xs font-bold text-slate-800">
          {{ groupLabel(group) }}
        </h3>
        <p
          v-if="group.sources.length === 0"
          class="mb-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[0.7rem] leading-4 text-slate-500"
        >
          {{ t("evidence.emptyGroup") }}
        </p>
        <ul v-else class="mb-0 space-y-1.5">
          <li
            v-for="source in group.sources"
            :key="source.id"
            class="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[0.7rem] leading-4 text-slate-600"
          >
            <a
              v-if="source.url"
              :href="source.url"
              target="_blank"
              rel="noreferrer"
              class="font-bold text-cyan-900 underline"
            >
              {{ source.title }}
            </a>
            <p v-else class="mb-0 font-bold text-slate-700">
              {{ source.title }}
            </p>
            <p v-if="source.snippet" class="mb-0 mt-0.5">
              {{ source.snippet }}
            </p>
          </li>
        </ul>
      </section>

      <p class="mb-0 mt-2 text-[0.68rem] leading-4 text-slate-500">
        {{ t("evidence.demoNote") }}
      </p>
    </div>
  </section>
</template>
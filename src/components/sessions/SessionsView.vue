<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { ConversationTurn } from "../../services/conversationTurns";
import { groupTurnsIntoSessions, searchSessions } from "../../services/sessions";
import SkeletonLines from "../ui/SkeletonLines.vue";
import DataExportPanel from "./DataExportPanel.vue";
import SessionReportCard from "./SessionReportCard.vue";

const props = withDefaults(
  defineProps<{ turns: ConversationTurn[]; loading?: boolean }>(),
  { loading: false },
);
const { t, locale } = useI18n();

const query = ref("");
const selectedId = ref("");
const sessions = computed(() => groupTurnsIntoSessions(props.turns));
const visible = computed(() => searchSessions(sessions.value, query.value));
const selected = computed(
  () => visible.value.find((session) => session.id === selectedId.value) ?? visible.value[0] ?? null,
);
watch(selected, (session) => {
  selectedId.value = session?.id ?? "";
});

function when(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(timestamp));
  } catch {
    return "";
  }
}
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col gap-3" aria-labelledby="sessions-title" data-testid="sessions-view">
    <header class="flex shrink-0 flex-wrap items-end justify-between gap-3 print:hidden">
      <div>
        <h1 id="sessions-title" class="m-0 text-xl font-bold tracking-tight text-slate-900">
          {{ t("sessions.title") }}
        </h1>
        <p class="m-0 mt-0.5 text-sm text-slate-600">{{ t("sessions.subtitle") }}</p>
      </div>
      <label class="block w-full max-w-sm text-xs font-bold text-slate-700">
        {{ t("sessions.search") }}
        <input
          v-model="query"
          type="search"
          class="mt-1 min-h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          :placeholder="t('sessions.searchPlaceholder')"
          data-testid="sessions-search"
        />
      </label>
    </header>

    <DataExportPanel v-if="sessions.length > 0" class="shrink-0" :sessions="sessions" />

    <div
      v-if="loading && sessions.length === 0"
      class="max-w-xl rounded-xl border border-slate-200 bg-white p-4"
      data-testid="sessions-loading"
    >
      <SkeletonLines :lines="4" :label="t('loading.sessions')" />
    </div>
    <p
      v-else-if="sessions.length === 0"
      class="m-auto max-w-md rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-base leading-7 text-slate-600"
      data-testid="sessions-empty"
    >
      {{ t("sessions.empty") }}
    </p>

    <div v-else class="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <ul
        class="m-0 flex min-h-0 list-none flex-col gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 print:hidden"
        :aria-label="t('sessions.listLabel')"
        data-testid="sessions-list"
      >
        <li v-if="visible.length === 0" class="p-3 text-sm text-slate-600" data-testid="sessions-no-match">
          {{ t("sessions.noMatch") }}
        </li>
        <li v-for="session in visible" :key="session.id">
          <button
            type="button"
            class="w-full rounded-lg border px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            :class="
              selected?.id === session.id
                ? 'border-cyan-700 bg-cyan-50'
                : 'border-transparent hover:bg-slate-50'
            "
            :aria-current="selected?.id === session.id ? 'true' : undefined"
            data-testid="session-item"
            @click="selectedId = session.id"
          >
            <span class="block text-xs font-semibold text-slate-500">
              {{ when(session.startedAt) }} · {{ t("sessions.turnCount", session.turns.length) }}
            </span>
            <span class="mt-0.5 block break-words text-sm font-semibold leading-5 text-slate-900">
              {{ session.title }}
            </span>
          </button>
        </li>
      </ul>

      <div class="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-4 print:border-0 print:p-0">
        <SessionReportCard v-if="selected" :session="selected" />
      </div>
    </div>
  </section>
</template>

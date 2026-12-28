<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import mascot from "../assets/askoract-app-icon-master.png";
import type { AppLocale } from "../i18n";
import { reviewRun, type Copy, type ReviewCase } from "./fixtures";
import ReviewIcon from "./ReviewIcon.vue";

const { t, locale } = useI18n({ useScope: "global" });
const text = (copy: Copy) => copy[locale.value as AppLocale];
const queue: readonly ReviewCase[] = reviewRun.recommendations;
const index = ref(0);
const item = computed(() => queue[index.value]);
const bookmarks = ref(new Set<string>());
const marked = computed(() => bookmarks.value.has(item.value.case_id));
const citedOnly = ref(false);
const isCited = (id: string) => item.value.evidence_ids.includes(id);
const rows = computed(() => item.value.sources.filter(row => !citedOnly.value || isCited(row.id)));

watchEffect(() => {
  document.documentElement.lang = locale.value;
  document.title = `AskOrAct · ${t("desk.title")}`;
});

function select(position: number) {
  if (!queue[position] || position === index.value) return;
  index.value = position;
  citedOnly.value = false;
}

function toggleBookmark() {
  const id = item.value.case_id;
  if (marked.value) bookmarks.value.delete(id);
  else bookmarks.value.add(id);
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
    <header class="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-7">
      <div class="flex items-center gap-2">
        <img :src="mascot" alt="" class="size-9 rounded-lg" />
        <strong class="text-lg tracking-tight">AskOrAct</strong>
      </div>
      <span class="hidden border-l border-slate-200 pl-4 font-semibold text-slate-700 sm:block">{{ t("desk.title") }}</span>
      <div class="ml-auto flex flex-wrap items-center gap-2 sm:gap-5">
        <span class="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-sm font-semibold text-cyan-900">
          {{ t("desk.synthetic") }}
        </span>
        <div class="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="group" :aria-label="t('lang.label')">
          <button v-for="code in (['en', 'zh-CN'] as const)" :key="code" type="button" :lang="code"
            class="min-h-8 rounded-md px-2.5 text-sm font-semibold"
            :class="locale === code ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-slate-200'"
            :aria-pressed="locale === code" @click="locale = code">
            {{ code === "en" ? t("lang.en") : t("lang.zh") }}
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto grid w-full max-w-[90rem] grow grid-cols-1 content-start gap-5 p-4 lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-8 lg:px-7 lg:py-6">
      <nav aria-labelledby="queue-heading">
        <div class="mb-3 flex items-center justify-between lg:mb-4 lg:min-h-10">
          <h2 id="queue-heading" class="font-bold">{{ t("desk.queue") }}</h2>
          <span class="rounded-full bg-slate-200 px-2 text-sm font-semibold text-slate-700">{{ queue.length }}</span>
        </div>
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 lg:gap-3">
          <button v-for="(entry, i) in queue" :key="entry.case_id" type="button"
            class="flex items-center gap-3 rounded-xl border bg-white p-3 text-left shadow-xs hover:border-cyan-700 lg:p-4"
            :class="i === index ? 'border-cyan-700 ring-1 ring-cyan-700' : 'border-slate-200'"
            :aria-current="i === index ? 'true' : undefined" :data-action="entry.action" @click="select(i)">
            <span class="symbol"><ReviewIcon :name="entry.action" class="size-5" /></span>
            <span class="min-w-0">
              <span class="block font-semibold">{{ text(entry.title) }}</span>
              <span class="mt-0.5 block text-sm font-medium text-slate-600">
                {{ entry.case_id }} · <span class="action-code">{{ entry.action }}</span>
              </span>
            </span>
            <span v-if="bookmarks.has(entry.case_id)" class="ml-auto text-cyan-800">
              <ReviewIcon name="bookmark" filled class="size-4" />
              <span class="sr-only">{{ t("desk.saved") }}</span>
            </span>
          </button>
        </div>
      </nav>

      <main class="min-w-0" :data-action="item.action">
        <div class="mb-4 flex flex-wrap items-center gap-3">
          <h1 class="mr-auto text-2xl font-bold tracking-tight" aria-live="polite" aria-atomic="true">
            {{ text(item.title) }}
          </h1>
          <button type="button" class="control" :aria-pressed="marked" @click="toggleBookmark">
            <ReviewIcon name="bookmark" class="size-4" :filled="marked" />
            {{ marked ? t("desk.saved") : t("desk.bookmark") }}
          </button>
          <div class="flex items-center gap-2">
            <button type="button" class="control" :disabled="index === 0" :aria-label="t('desk.previous')" @click="select(index - 1)">
              <ReviewIcon name="arrow" class="size-5 rotate-180" />
            </button>
            <span class="text-sm font-semibold tabular-nums text-slate-600">{{ index + 1 }} / {{ queue.length }}</span>
            <button type="button" class="control" :disabled="index === queue.length - 1" :aria-label="t('desk.next')" @click="select(index + 1)">
              <ReviewIcon name="arrow" class="size-5" />
            </button>
          </div>
        </div>

        <section aria-labelledby="proposal" class="proposal rounded-2xl border bg-white shadow-xs">
          <div class="tint rounded-t-2xl px-5 py-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-bold">
                <ReviewIcon :name="item.action" class="size-5" />
                {{ t('desk.actions.' + item.action) }}
                <span class="action-code">{{ item.action }}</span>
              </div>
              <span class="flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900">
                <ReviewIcon name="clock" class="size-4" />{{ t("desk.pending") }}
              </span>
            </div>
            <h2 id="proposal" class="mt-3 text-xl font-semibold leading-snug text-slate-950 sm:text-2xl">
              {{ text(item.proposal) }}
            </h2>
          </div>
          <dl class="grid gap-3 px-5 py-4 leading-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
            <dt class="font-semibold text-slate-600">{{ t("desk.rationale") }}</dt>
            <dd>{{ text(item.rationale) }}</dd>
            <dt class="font-semibold text-slate-600">{{ t("desk.missing") }}</dt>
            <dd>
              <span v-if="!item.missing_evidence_ids.length">{{ t("desk.noGaps") }}</span>
              <span v-for="id in item.missing_evidence_ids" :key="id" class="block">
                {{ text(item.missing[id]) }}
              </span>
            </dd>
          </dl>
        </section>

        <section aria-labelledby="sources" class="mt-5 rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div class="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-2">
            <h2 id="sources" class="flex items-center gap-2 font-bold">
              <ReviewIcon name="source" class="size-5 text-slate-600" />{{ t("desk.sources") }}
              <span class="text-sm font-medium text-slate-600">{{ rows.length }} / {{ item.sources.length }}</span>
            </h2>
            <label v-if="item.sources.some(row => !isCited(row.id))" class="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium">
              <input v-model="citedOnly" type="checkbox" class="size-4 accent-cyan-800" />
              {{ t("desk.citedOnly") }}
            </label>
          </div>
          <ol class="divide-y divide-slate-100 px-5">
            <li v-for="row in rows" :key="row.id" class="flex items-start gap-3 py-3">
              <span class="rounded-md bg-slate-100 px-2 py-1 font-mono text-sm font-semibold text-slate-700">{{ row.id }}</span>
              <div class="min-w-0 grow">
                <div class="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <strong>{{ text(row.from) }}</strong>
                  <span v-if="isCited(row.id)" class="rounded bg-cyan-50 px-1.5 font-semibold text-cyan-800">{{ t("desk.cited") }}</span>
                  <span class="ml-auto tabular-nums">{{ row.time }}</span>
                </div>
                <p class="mt-1 leading-6">{{ text(row.text) }}</p>
              </div>
            </li>
          </ol>
        </section>
      </main>
    </div>
  </div>
</template>

<style scoped>
@reference "../style.css";

button { cursor: pointer; }
button:disabled { cursor: default; }
:focus-visible { outline: 3px solid var(--color-cyan-800); outline-offset: 3px; }
.control {
  @apply inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700;
}
.control:enabled:hover, .control[aria-pressed="true"] {
  @apply border-cyan-700 bg-cyan-50 text-cyan-900;
}
.control:disabled { @apply border-slate-200 bg-slate-100 text-slate-500; }
[data-action="ask"] { --ink: var(--color-cyan-800); --wash: var(--color-cyan-50); }
[data-action="commit"] { --ink: var(--color-emerald-800); --wash: var(--color-emerald-50); }
[data-action="abstain"] { --ink: var(--color-amber-900); --wash: var(--color-amber-50); }
[data-action="escalate"] { --ink: var(--color-violet-800); --wash: var(--color-violet-50); }
.proposal { border-color: color-mix(in srgb, var(--ink) 25%, white); }
.tint, .symbol { color: var(--ink); background: var(--wash); }
.symbol { @apply grid size-10 shrink-0 place-items-center rounded-xl; }
.action-code { @apply font-mono text-xs font-bold tracking-wider uppercase; color: var(--ink); }
</style>

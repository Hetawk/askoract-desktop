<script setup lang="ts">
import { useI18n } from "vue-i18n";
import mascot from "../assets/askoract-app-icon-master.png";

const { t } = useI18n();
</script>

<template>
  <div class="grid min-w-0 grid-cols-1 gap-3 sm:gap-4">
    <section class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-labelledby="robot-title">
      <div class="mb-3 flex min-w-0 items-start justify-between gap-2 sm:mb-4 sm:gap-3">
        <div class="min-w-0">
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            {{ t("workflow.robotPresence") }}
          </p>
          <h2 id="robot-title" class="truncate text-base font-bold tracking-tight text-slate-900">
            {{ t("workflow.mascotStatus") }}
          </h2>
        </div>
        <span class="max-w-[45%] shrink-0 truncate rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[0.68rem] font-semibold text-amber-900 sm:px-2.5">
          {{ t("workflow.noTelemetry") }}
        </span>
      </div>
      <div class="flex min-w-0 items-center gap-3">
        <img class="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover" :src="mascot" alt="" />
        <div class="min-w-0">
          <strong class="text-sm text-slate-800">{{ t("workflow.mascotOnly") }}</strong>
          <p class="mb-0 mt-1 text-xs leading-5 break-words text-slate-500">
            {{ t("workflow.noRobot") }}
          </p>
        </div>
      </div>
    </section>

    <section class="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-labelledby="activity-title">
      <div class="mb-3 flex min-w-0 items-start justify-between gap-2 sm:mb-4 sm:gap-3">
        <div class="min-w-0">
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            {{ t("workflow.sessionFeedback") }}
          </p>
          <h2 id="activity-title" class="truncate text-base font-bold tracking-tight text-slate-900">
            {{ t("workflow.activity") }}
          </h2>
        </div>
        <span class="max-w-[45%] shrink-0 truncate rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[0.68rem] font-semibold text-slate-600 sm:px-2.5">
          {{ t("workflow.metadataOnly") }}
        </span>
      </div>
      <ol class="m-0 grid list-none gap-4 p-0">
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-cyan-800" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">{{ t("workflow.sessionReady") }}</strong>
            <small class="text-xs text-slate-500">{{ t("workflow.noPatient") }}</small>
          </div>
        </li>
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-cyan-800" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">{{ t("workflow.waitingWake") }}</strong>
            <small class="text-xs text-slate-500">{{ t("workflow.orTalk") }}</small>
          </div>
        </li>
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-amber-700" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">{{ t("workflow.awaitingReview") }}</strong>
            <small class="text-xs text-slate-500">{{ t("workflow.noAction") }}</small>
          </div>
        </li>
      </ol>
    </section>
  </div>
</template>

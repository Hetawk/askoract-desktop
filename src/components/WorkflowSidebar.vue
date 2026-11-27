<script setup lang="ts">
import mascot from "../assets/askoract-app-icon-master.png";
</script>

<template>
  <div class="grid grid-cols-1 gap-4">
    <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="robot-title">
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            Robot presence
          </p>
          <h2 id="robot-title" class="text-base font-bold tracking-tight text-slate-900">
            Mascot status
          </h2>
        </div>
        <span class="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[0.68rem] font-semibold text-amber-900">
          No telemetry
        </span>
      </div>
      <div class="flex items-center gap-3">
        <img class="h-11 w-11 rounded-lg border border-slate-200 object-cover" :src="mascot" alt="" />
        <div>
          <strong class="text-sm text-slate-800">Interface mascot only</strong>
          <p class="mb-0 mt-1 text-xs leading-5 text-slate-500">
            No robot connection is configured. Physical movement is not shown.
          </p>
        </div>
      </div>
    </section>

    <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="activity-title">
      <div class="mb-4 flex items-start justify-between gap-3">
        <div>
          <p class="mb-1 text-[0.65rem] font-bold uppercase tracking-[0.12em] text-cyan-800">
            Session feedback
          </p>
          <h2 id="activity-title" class="text-base font-bold tracking-tight text-slate-900">
            Workflow activity
          </h2>
        </div>
        <span class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[0.68rem] font-semibold text-slate-600">
          Metadata only
        </span>
      </div>
      <ol class="m-0 grid list-none gap-4 p-0">
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-cyan-800" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">Synthetic case ready</strong>
            <small class="text-xs text-slate-500">No patient information loaded</small>
          </div>
        </li>
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-cyan-800" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">Waiting for voice input</strong>
            <small class="text-xs text-slate-500">Push-to-talk is off</small>
          </div>
        </li>
        <li class="flex gap-2.5">
          <span class="mt-1 h-2 w-2 shrink-0 rounded-full border-2 border-amber-700" aria-hidden="true"></span>
          <div>
            <strong class="block text-sm font-semibold text-slate-700">Awaiting human review</strong>
            <small class="text-xs text-slate-500">No action taken</small>
          </div>
        </li>
      </ol>
    </section>
  </div>
</template>

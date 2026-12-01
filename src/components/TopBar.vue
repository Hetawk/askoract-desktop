<script setup lang="ts">
import mascot from "../assets/askoract-app-icon-master.png";

defineProps<{
  apiStatus: "checking" | "connected" | "disconnected";
}>();
</script>

<template>
  <header
    class="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8"
  >
    <div class="flex min-w-0 items-center gap-2">
      <img class="h-7 w-7 shrink-0 rounded-md object-cover" :src="mascot" alt="" />
      <span class="truncate text-sm font-bold tracking-tight text-slate-900">
        AskOrAct <span class="font-medium text-slate-500">Desktop</span>
      </span>
    </div>
    <div class="flex shrink-0 items-center gap-2 text-[0.7rem]">
      <span
        class="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>
        Local-first
      </span>
      <span
        class="hidden rounded-md border px-2 py-0.5 sm:inline-flex"
        :class="
          apiStatus === 'connected'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : apiStatus === 'checking'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-600'
        "
        role="status"
        aria-live="polite"
      >
        {{
          apiStatus === "connected"
            ? "Local API connected"
            : apiStatus === "checking"
              ? "Checking local API…"
              : "API not connected"
        }}
      </span>
    </div>
  </header>
</template>

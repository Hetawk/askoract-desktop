<script setup lang="ts">
import mascot from "../assets/askoract-app-icon-master.png";

defineProps<{
  apiStatus: "checking" | "connected" | "disconnected";
}>();
</script>

<template>
  <header
    class="flex min-h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 sm:px-8 lg:px-14"
  >
    <div class="flex items-center gap-2.5">
      <img class="h-9 w-9 rounded-lg object-cover" :src="mascot" alt="" />
      <span class="font-bold tracking-tight text-slate-900">
        AskOrAct <span class="font-medium text-slate-500">Desktop</span>
      </span>
    </div>
    <div class="flex items-center gap-2 text-xs">
      <span
        class="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>
        Local-first
      </span>
      <span
        class="hidden rounded-full border px-2.5 py-1 sm:inline-flex"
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

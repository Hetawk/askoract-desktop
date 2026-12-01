<script setup lang="ts">
import { useI18n } from "vue-i18n";
import mascot from "../assets/askoract-app-icon-master.png";
import { persistLocale, type AppLocale } from "../i18n";

defineProps<{
  apiStatus: "checking" | "connected" | "disconnected";
}>();

const { t, locale } = useI18n();

function setLocale(next: AppLocale) {
  locale.value = next;
  persistLocale(next);
}
</script>

<template>
  <header
    class="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-slate-200 bg-white px-3 py-1.5 sm:gap-x-3 sm:px-5 lg:px-8 short:min-h-10 short:py-1"
    data-testid="app-header"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <img class="h-7 w-7 shrink-0 rounded-md object-cover short:h-6 short:w-6" :src="mascot" alt="" />
      <span class="min-w-0 truncate text-sm font-bold tracking-tight text-slate-900">
        {{ t("app.name") }}
        <span class="font-medium text-slate-500">{{ t("app.desktop") }}</span>
      </span>
    </div>
    <div class="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5 text-[0.7rem] sm:gap-2">
      <div
        class="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
        role="group"
        :aria-label="t('lang.label')"
        data-testid="language-switcher"
      >
        <button
          type="button"
          class="min-h-7 rounded px-1.5 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 sm:px-2"
          :class="
            locale === 'en'
              ? 'bg-cyan-900 text-white'
              : 'text-slate-600 hover:bg-white'
          "
          :aria-pressed="locale === 'en'"
          :aria-label="t('lang.switchToEn')"
          data-testid="locale-en"
          @click="setLocale('en')"
        >
          {{ t("lang.en") }}
        </button>
        <button
          type="button"
          class="min-h-7 rounded px-1.5 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 sm:px-2"
          :class="
            locale === 'zh-CN'
              ? 'bg-cyan-900 text-white'
              : 'text-slate-600 hover:bg-white'
          "
          :aria-pressed="locale === 'zh-CN'"
          :aria-label="t('lang.switchToZh')"
          data-testid="locale-zh"
          @click="setLocale('zh-CN')"
        >
          {{ t("lang.zh") }}
        </button>
      </div>
      <span
        class="hidden items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 short:hidden md:inline-flex"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>
        {{ t("app.localFirst") }}
      </span>
      <span
        class="hidden max-w-[11rem] truncate rounded-md border px-2 py-0.5 lg:inline-flex"
        :class="
          apiStatus === 'connected'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : apiStatus === 'checking'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-600'
        "
        role="status"
        aria-live="polite"
        data-testid="api-status"
      >
        {{
          apiStatus === "connected"
            ? t("api.connected")
            : apiStatus === "checking"
              ? t("api.checking")
              : t("api.disconnected")
        }}
      </span>
      <!-- Compact API cue when the full badge is hidden -->
      <span
        class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 lg:hidden"
        :class="
          apiStatus === 'connected'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : apiStatus === 'checking'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-600'
        "
        role="status"
        aria-live="polite"
        data-testid="api-status-compact"
        :title="
          apiStatus === 'connected'
            ? t('api.connected')
            : apiStatus === 'checking'
              ? t('api.checking')
              : t('api.disconnected')
        "
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :class="
            apiStatus === 'connected'
              ? 'bg-emerald-600'
              : apiStatus === 'checking'
                ? 'bg-amber-500'
                : 'bg-slate-400'
          "
          aria-hidden="true"
        ></span>
        <span class="sr-only">
          {{
            apiStatus === "connected"
              ? t("api.connected")
              : apiStatus === "checking"
                ? t("api.checking")
                : t("api.disconnected")
          }}
        </span>
        API
      </span>
    </div>
  </header>
</template>

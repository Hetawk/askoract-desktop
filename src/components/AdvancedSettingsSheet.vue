<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import type { SpeechLanguage } from "../services/speechLanguage";

defineProps<{
  autoSpeakEnabled: boolean;
  bargeInEnabled: boolean;
  speechLanguage: SpeechLanguage;
}>();

const emit = defineEmits<{
  "update:autoSpeakEnabled": [value: boolean];
  "update:bargeInEnabled": [value: boolean];
  "update:speechLanguage": [value: SpeechLanguage];
}>();

const { t } = useI18n();
const open = ref(false);
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-white shadow-sm"
    data-testid="advanced-settings"
  >
    <button
      class="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      :aria-expanded="open"
      data-testid="advanced-settings-toggle"
      @click="open = !open"
    >
      <span>{{ t("advanced.title") }}</span>
      <span class="text-xs font-semibold text-slate-500">
        {{ open ? t("advanced.hide") : t("advanced.show") }}
      </span>
    </button>

    <div
      v-if="open"
      class="space-y-3 border-t border-slate-100 px-3 py-3"
      data-testid="advanced-settings-body"
    >
      <p class="m-0 text-xs leading-5 text-slate-600">
        {{ t("advanced.intro") }}
      </p>

      <label class="flex items-center justify-between gap-3 text-sm text-slate-800">
        <span>
          <span class="font-bold">{{ t("advanced.autoSpeak") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ t("advanced.autoSpeakHint") }}
          </span>
        </span>
        <input
          class="h-4 w-4 accent-cyan-800"
          type="checkbox"
          data-testid="advanced-auto-speak"
          :checked="autoSpeakEnabled"
          @change="
            emit(
              'update:autoSpeakEnabled',
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
      </label>

      <label class="flex items-center justify-between gap-3 text-sm text-slate-800">
        <span>
          <span class="font-bold">{{ t("advanced.bargeIn") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ t("advanced.bargeInHint") }}
          </span>
        </span>
        <input
          class="h-4 w-4 accent-cyan-800"
          type="checkbox"
          data-testid="advanced-barge-in"
          :checked="bargeInEnabled"
          @change="
            emit(
              'update:bargeInEnabled',
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
      </label>

      <div>
        <p class="mb-1.5 text-xs font-bold text-slate-800">
          {{ t("advanced.speechLanguage") }}
        </p>
        <p class="mb-2 text-xs leading-5 text-slate-500">
          {{ t("advanced.speechLanguageHint") }}
        </p>
        <div
          class="flex flex-wrap gap-1.5"
          role="group"
          :aria-label="t('advanced.speechLanguage')"
        >
          <button
            v-for="opt in [
              { id: 'en' as const, label: t('advanced.speechEn') },
              { id: 'zh-CN' as const, label: t('advanced.speechZh') },
              { id: 'fr' as const, label: t('advanced.speechFr') },
            ]"
            :key="opt.id"
            class="min-h-9 rounded-md border px-2.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            :class="
              speechLanguage === opt.id
                ? 'border-cyan-800 bg-cyan-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            "
            type="button"
            :data-testid="`speech-lang-${opt.id}`"
            :aria-pressed="speechLanguage === opt.id"
            @click="emit('update:speechLanguage', opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

    </div>
  </section>
</template>

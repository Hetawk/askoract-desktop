<script setup lang="ts">
import { useI18n } from "vue-i18n";

/**
 * Language switch and Help, in the same top-left spot on every screen
 * (staff shell and patient kiosk).
 */
withDefaults(
  defineProps<{
    locale: string;
    /** Kiosk targets are larger for touch while standing. */
    size?: "compact" | "kiosk";
  }>(),
  { size: "compact" },
);

const emit = defineEmits<{
  setLocale: [locale: "en" | "zh-CN"];
  help: [];
}>();

const { t } = useI18n();
const LOCALES = [
  { id: "en", label: "lang.en", aria: "lang.switchToEn", testid: "locale-en" },
  { id: "zh-CN", label: "lang.zh", aria: "lang.switchToZh", testid: "locale-zh" },
] as const;
</script>

<template>
  <div class="flex shrink-0 items-center gap-1.5" data-testid="corner-controls">
    <div
      class="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
      role="group"
      :aria-label="t('lang.label')"
      data-testid="language-switcher"
    >
      <button
        v-for="item in LOCALES"
        :key="item.id"
        type="button"
        class="rounded font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        :class="[
          size === 'kiosk' ? 'min-h-12 px-4 text-base' : 'min-h-8 px-2 text-[0.7rem]',
          locale === item.id ? 'bg-cyan-900 text-white' : 'text-slate-600 hover:bg-white',
        ]"
        :aria-pressed="locale === item.id"
        :aria-label="t(item.aria)"
        :data-testid="item.testid"
        @click="emit('setLocale', item.id)"
      >
        {{ t(item.label) }}
      </button>
    </div>
    <button
      type="button"
      class="rounded-md border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      :class="size === 'kiosk' ? 'min-h-12 px-4 text-base' : 'min-h-8 px-2.5 text-[0.7rem]'"
      data-testid="corner-help"
      @click="emit('help')"
    >
      {{ t("corner.help") }}
    </button>
  </div>
</template>

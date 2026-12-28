<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import mascot from "../assets/askoract-app-icon-master.png";
import { persistLocale, type AppLocale } from "../i18n";

defineProps<{
  apiStatus: "checking" | "connected" | "disconnected";
}>();

const emit = defineEmits<{
  checkConnection: [];
  openKiosk: [];
}>();

const { t, locale } = useI18n();
const contactOpen = ref(false);

const CONTACT_EMAIL = "enoch.dongbo@ekddigital.com";
const CONTACT_PHONE = "+8618506832159";
const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;
const CONTACT_TEL = `tel:${CONTACT_PHONE}`;

function setLocale(next: AppLocale) {
  locale.value = next;
  persistLocale(next);
}

function onDocClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!target?.closest("[data-testid='contact-menu']")) {
    contactOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener("click", onDocClick);
});
onUnmounted(() => {
  document.removeEventListener("click", onDocClick);
});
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
          class="min-h-8 rounded px-2 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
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
          class="min-h-8 rounded px-2 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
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
        class="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800"
        data-testid="local-first-badge"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>
        {{ t("app.localFirst") }}
      </span>

      <button
        type="button"
        class="inline-flex max-w-[12rem] items-center gap-1.5 truncate rounded-md border px-2 py-1 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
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
        :title="t('api.checkConnection')"
        :aria-label="
          apiStatus === 'checking' ? t('api.checkingAria') : t('api.checkAria')
        "
        @click="emit('checkConnection')"
      >
        <span
          class="h-1.5 w-1.5 shrink-0 rounded-full"
          :class="
            apiStatus === 'connected'
              ? 'bg-emerald-600'
              : apiStatus === 'checking'
                ? 'bg-amber-500'
                : 'bg-slate-400'
          "
          aria-hidden="true"
        ></span>
        <span class="truncate">
          {{
            apiStatus === "connected"
              ? t("api.connected")
              : apiStatus === "checking"
                ? t("api.checking")
                : t("api.disconnected")
          }}
        </span>
      </button>

      <button
        type="button"
        class="min-h-8 rounded-md border border-cyan-700 bg-white px-2.5 font-bold text-cyan-900 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
        :title="t('app.openKioskHint')"
        data-testid="open-kiosk"
        @click="emit('openKiosk')"
      >
        {{ t("app.openKiosk") }}
      </button>

      <div class="relative" data-testid="contact-menu">
        <button
          type="button"
          class="min-h-8 rounded-md border border-slate-200 bg-white px-2.5 font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          :aria-expanded="contactOpen"
          :aria-label="t('app.contactAria')"
          data-testid="contact-button"
          @click.stop="contactOpen = !contactOpen"
        >
          {{ t("app.contact") }}
        </button>
        <div
          v-if="contactOpen"
          class="absolute right-0 z-20 mt-1 w-[min(18rem,calc(100vw-1.5rem))] rounded-lg border border-slate-200 bg-white p-3 shadow-lg"
          role="dialog"
          :aria-label="t('contact.title')"
          data-testid="contact-panel"
        >
          <p class="m-0 text-sm font-bold text-slate-900">{{ t("contact.title") }}</p>
          <p class="mb-0 mt-1 text-xs leading-5 text-slate-600">{{ t("contact.body") }}</p>
          <ul class="m-0 mt-2 list-none space-y-2 p-0 text-xs">
            <li>
              <span class="block font-semibold text-slate-500">{{ t("contact.support") }}</span>
              <a
                class="font-semibold text-cyan-900 underline-offset-2 hover:underline"
                :href="CONTACT_MAILTO"
                data-testid="contact-email"
              >{{ CONTACT_EMAIL }}</a>
            </li>
            <li>
              <span class="block font-semibold text-slate-500">{{ t("contact.phone") }}</span>
              <a
                class="font-semibold text-cyan-900 underline-offset-2 hover:underline"
                :href="CONTACT_TEL"
                data-testid="contact-phone"
              >{{ CONTACT_PHONE }}</a>
            </li>
          </ul>
          <p class="mb-0 mt-2 text-[0.65rem] leading-4 text-slate-500">
            {{ t("contact.disclaimer") }}
          </p>
          <button
            type="button"
            class="mt-2 min-h-8 w-full rounded-md border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            data-testid="contact-close"
            @click="contactOpen = false"
          >
            {{ t("contact.close") }}
          </button>
        </div>
      </div>
    </div>
  </header>
</template>

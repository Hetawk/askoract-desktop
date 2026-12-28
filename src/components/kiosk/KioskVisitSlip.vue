<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { KioskPath, VisitType } from "../../services/kioskFlow";
import type { IssuedVisit } from "../../services/visits";
import VisitCodes from "../visits/VisitCodes.vue";

/**
 * The patient's visit slip. A real print layout (72 mm wide, so it fits a
 * receipt printer and sits centred on A4): number, name with initial, date
 * and time, where to go, QR and barcode. No document number, no full name.
 */
defineProps<{ visit: IssuedVisit; path: KioskPath | null; visitType: VisitType | null }>();
const { t, locale } = useI18n();

const issuedAt = new Date();
function when(): string {
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }).format(issuedAt);
  } catch {
    return issuedAt.toISOString();
  }
}
</script>

<template>
  <section
    class="print-area visit-slip rounded-2xl border border-slate-300 bg-white px-5 py-4 text-center text-slate-900"
    :aria-label="t('slip.title')"
    data-testid="visit-slip"
  >
    <p class="m-0 text-sm font-bold uppercase tracking-wide">{{ t("slip.clinic") }}</p>
    <p class="m-0 text-xs text-slate-600">{{ t("slip.title") }}</p>
    <p class="m-0 mt-2 text-6xl font-black leading-none" data-testid="slip-number">{{ visit.visitNumber }}</p>
    <p v-if="visit.displayName" class="m-0 mt-2 text-lg font-bold" data-testid="slip-name">{{ visit.displayName }}</p>
    <p class="m-0 mt-1 text-sm">{{ when() }}</p>
    <p class="m-0 mt-1 text-sm">
      {{ path === "referral" ? t("kiosk.path.referral") : visitType === "followup" ? t("kiosk.visitType.followup") : t("kiosk.visitType.first") }}
    </p>
    <p class="m-0 mt-2 text-base font-bold">{{ t("slip.goTo") }}</p>
    <VisitCodes class="mt-3" :token="visit.token" :qr-size="132" />
    <p class="m-0 mt-2 text-[0.7rem] leading-4 text-slate-600">{{ t("slip.notice") }}</p>
  </section>
</template>

<style scoped>
.visit-slip {
  width: 72mm;
  max-width: 100%;
}
@media print {
  .visit-slip {
    border: 0;
    border-radius: 0;
    width: 72mm !important;
  }
}
</style>

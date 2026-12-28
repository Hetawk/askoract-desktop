<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { AppView } from "../../services/shellPrefs";

defineProps<{
  view: AppView;
  collapsed: boolean;
  sessionCount: number;
  waitingCount?: number;
}>();

const emit = defineEmits<{
  "update:view": [view: AppView];
  "update:collapsed": [collapsed: boolean];
  openKiosk: [];
}>();

const { t } = useI18n();

const ITEMS: Array<{ id: AppView; icon: string }> = [
  // Simple line icons (24 × 24 paths), drawn for this app.
  { id: "conversation", icon: "M4 5h16v10H9l-5 4z" },
  { id: "incoming", icon: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 8v6M14 11h6" },
  { id: "sessions", icon: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" },
  { id: "sources", icon: "M6 4h9l3 3v13H6zM14 4v4h4M9 12h6M9 16h6" },
  { id: "connections", icon: "M9 7H7a5 5 0 0 0 0 10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8" },
  { id: "help", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01" },
];
const KIOSK_ICON = "M7 3h10v18H7zM10 17h4";
const ITEM =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800";
</script>

<template>
  <nav
    class="flex shrink-0 flex-col gap-1 border-r border-slate-200 bg-white p-2 transition-[width] duration-150 motion-reduce:transition-none"
    :class="collapsed ? 'w-[3.75rem]' : 'w-56'"
    :aria-label="t('nav.label')"
    data-testid="sidebar-nav"
  >
    <button
      v-for="item in ITEMS"
      :key="item.id"
      type="button"
      :class="[
        ITEM,
        view === item.id
          ? 'bg-cyan-900 text-white'
          : 'text-slate-700 hover:bg-slate-100',
        collapsed ? 'justify-center px-0' : '',
      ]"
      :aria-current="view === item.id ? 'page' : undefined"
      :aria-label="t(`nav.${item.id}`)"
      :title="collapsed ? t(`nav.${item.id}`) : undefined"
      :data-testid="`nav-${item.id}`"
      @click="emit('update:view', item.id)"
    >
      <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path :d="item.icon" />
      </svg>
      <span v-if="!collapsed" class="min-w-0 flex-1 truncate text-left">{{ t(`nav.${item.id}`) }}</span>
      <span
        v-if="item.id === 'incoming' && (waitingCount ?? 0) > 0"
        class="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white"
        :class="collapsed ? 'absolute ml-6 -mt-5' : ''"
        data-testid="nav-waiting-badge"
      >
        {{ waitingCount }}
      </span>
      <span
        v-if="!collapsed && item.id === 'sessions' && sessionCount > 0"
        class="rounded-full px-2 py-0.5 text-xs font-bold"
        :class="view === item.id ? 'bg-white/20' : 'bg-slate-100 text-slate-700'"
      >
        {{ sessionCount }}
      </span>
    </button>

    <div class="mt-auto flex flex-col gap-1 border-t border-slate-100 pt-2">
      <button
        type="button"
        :class="[ITEM, 'text-slate-700 hover:bg-slate-100', collapsed ? 'justify-center px-0' : '']"
        :aria-label="t('app.openKiosk')"
        :title="t('app.openKioskHint')"
        data-testid="nav-kiosk"
        @click="emit('openKiosk')"
      >
        <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="KIOSK_ICON" />
        </svg>
        <span v-if="!collapsed" class="truncate">{{ t("app.openKiosk") }}</span>
      </button>
      <button
        type="button"
        :class="[ITEM, 'text-slate-500 hover:bg-slate-100', collapsed ? 'justify-center px-0' : '']"
        :aria-expanded="!collapsed"
        :aria-label="collapsed ? t('nav.expand') : t('nav.collapse')"
        data-testid="nav-collapse"
        @click="emit('update:collapsed', !collapsed)"
      >
        <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="collapsed ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'" />
        </svg>
        <span v-if="!collapsed" class="truncate">{{ t("nav.collapse") }}</span>
      </button>
    </div>
  </nav>
</template>

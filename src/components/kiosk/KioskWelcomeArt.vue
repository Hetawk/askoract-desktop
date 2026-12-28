<script setup lang="ts">
import { ref } from "vue";
import welcome from "../../assets/kiosk-welcome.webp";

/**
 * Welcome picture for the first kiosk screen. Decorative only, with no text
 * in it, so it reads the same in every language. If the picture cannot be
 * shown, a simple figure drawn from shapes takes its place.
 */
const failed = ref(false);
</script>

<template>
  <div class="flex shrink-0 items-end justify-center" aria-hidden="true" data-testid="kiosk-welcome-art">
    <img
      v-if="!failed"
      :src="welcome"
      alt=""
      class="h-64 w-auto select-none lg:h-80"
      draggable="false"
      data-testid="kiosk-welcome-image"
      @error="failed = true"
    />
    <svg v-else class="h-64 w-auto lg:h-80" viewBox="0 0 200 240" data-testid="kiosk-welcome-fallback">
      <rect x="40" y="20" width="120" height="96" rx="36" fill="#e2e8f0" />
      <rect x="56" y="40" width="88" height="56" rx="22" fill="#0f172a" />
      <path d="M74 66q8-10 16 0M110 66q8-10 16 0" fill="none" stroke="#67e8f9" stroke-width="5" stroke-linecap="round" />
      <path d="M86 80q14 10 28 0" fill="none" stroke="#67e8f9" stroke-width="5" stroke-linecap="round" />
      <path d="M48 240v-70q0-36 52-36t52 36v70z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3" />
      <path d="M86 136l14 30 14-30" fill="#155e75" />
      <rect x="92" y="186" width="16" height="34" rx="3" fill="#155e75" />
      <rect x="83" y="195" width="34" height="16" rx="3" fill="#155e75" />
    </svg>
  </div>
</template>

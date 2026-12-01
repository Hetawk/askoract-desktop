import { mount } from "@vue/test-utils";
import type { Component } from "vue";
import { createAppI18n, type AppLocale } from "./index";

/** Shared i18n plugin for Vitest mounts (English by default). */
export function createTestI18n(locale: AppLocale = "en") {
  return createAppI18n(locale);
}

/** Mount a component with vue-i18n registered. */
export function mountWithI18n(component: Component, options: Record<string, unknown> = {}) {
  const locale = (options.locale as AppLocale | undefined) ?? "en";
  const { locale: _locale, global, ...rest } = options;
  const i18n = createTestI18n(locale);
  const globalOptions = (global as Record<string, unknown> | undefined) ?? {};
  const plugins = [
    ...((globalOptions.plugins as unknown[] | undefined) ?? []),
    i18n,
  ];
  return mount(component, {
    ...rest,
    global: {
      ...globalOptions,
      plugins,
    },
  } as never);
}

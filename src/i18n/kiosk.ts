import { computed, ref } from "vue";
import { persistLocale, readStoredLocale } from "./index";
import enJson from "./kiosk-en.json";

export type KioskLocale = "zh-CN" | "en";

const EN: Record<string, string> = enJson as Record<string, string>;
const SORTED_KEYS = Object.keys(EN).sort((a, b) => b.length - a.length);

const stored = readStoredLocale();
const locale = ref<KioskLocale>(stored === "en" ? "en" : "zh-CN");

/** Replace known Chinese kiosk phrases inside a string with English. */
export function translateKioskText(text: string): string {
  let result = text;
  for (const key of SORTED_KEYS) {
    if (result.includes(key)) {
      result = result.split(key).join(EN[key]);
    }
  }
  return result;
}

export function useKioskLocale() {
  const t = (
    source: string,
    params?: Record<string, string | number>,
  ): string => {
    let text = locale.value === "en" ? (EN[source] ?? source) : source;
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        text = text.split(`{${key}}`).join(String(value));
      }
    }
    return text;
  };

  const setLocale = (next: KioskLocale) => {
    locale.value = next;
    persistLocale(next);
  };

  return {
    locale: computed(() => locale.value),
    t,
    setLocale,
  };
}
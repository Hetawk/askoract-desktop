import { createApp } from "vue";
import { createAppI18n, detectInitialLocale } from "../i18n";
import "../style.css";
import ReviewDesk from "./ReviewDesk.vue";

// Start with the OS language without reading or changing the main app's preferences.
createApp(ReviewDesk).use(createAppI18n(detectInitialLocale(null))).mount("#app");

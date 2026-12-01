import { createApp } from "vue";
import App from "./App.vue";
import { createAppI18n } from "./i18n";
import "./style.css";

const i18n = createAppI18n();
createApp(App).use(i18n).mount("#app");

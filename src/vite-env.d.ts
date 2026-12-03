/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ASKORACT_SURFACE?: string;
  readonly VITE_WAKE_PHRASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}

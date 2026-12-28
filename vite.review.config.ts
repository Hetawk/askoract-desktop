import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// Do not load the conversation app, its .env, or its model-management middleware.
export default defineConfig({
  root: "src/review",
  envDir: false,
  publicDir: false,
  base: "./",
  plugins: [tailwindcss(), vue()],
  server: { host: "127.0.0.1", port: 1425, strictPort: true },
  build: { outDir: "../../dist-review", emptyOutDir: true, modulePreload: false },
});

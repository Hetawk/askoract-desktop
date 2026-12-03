/**
 * Which UI surface owns capture (camera / mic preview).
 *
 * - `tauri`: native AskOrAct Desktop window (preferred default via ./commands)
 * - `web`: intentional browser-only mode (`./commands --web` / `--vite`)
 * - `browser-shared`: accidental Cursor/browser tab of the Vite URL that Tauri
 *   also loads — must not auto-grab the camera and lock the native window
 */

export type CaptureSurface = "tauri" | "web" | "browser-shared";

export function resolveCaptureSurface(opts: {
  isTauri: boolean;
  envSurface?: string | null;
}): CaptureSurface {
  if (opts.isTauri) {
    return "tauri";
  }
  const env = (opts.envSurface ?? "").trim().toLowerCase();
  if (env === "web") {
    return "web";
  }
  return "browser-shared";
}

/** Auto-start camera only on intentional surfaces; shared Vite tabs stay off. */
export function shouldAutoStartCamera(surface: CaptureSurface): boolean {
  return surface === "tauri" || surface === "web";
}

export function readEnvCaptureSurface(
  env: ImportMetaEnv | Record<string, string | undefined> = import.meta.env,
): string | null {
  const value = env.VITE_ASKORACT_SURFACE;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Which screen the window opens on: the staff workspace (default) or the patient kiosk. */
export type SurfaceMode = "workspace" | "kiosk";

export const SURFACE_MODE_STORAGE_KEY = "askoract.desktop.surface";

export function readSurfaceMode(): SurfaceMode {
  try {
    return localStorage.getItem(SURFACE_MODE_STORAGE_KEY) === "kiosk"
      ? "kiosk"
      : "workspace";
  } catch {
    return "workspace";
  }
}

/**
 * Remember the choice and reload, so the camera and microphone of the screen
 * being left are fully released before the other screen starts.
 */
export function switchSurfaceMode(
  mode: SurfaceMode,
  reload: () => void = () => window.location.reload(),
): void {
  try {
    localStorage.setItem(SURFACE_MODE_STORAGE_KEY, mode);
  } catch {
    return;
  }
  reload();
}

import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";

export async function checkForDesktopUpdate(): Promise<Update | null> {
  if (!isTauri()) {
    return null;
  }
  return check({ timeout: 15_000 });
}

/** Download and stage the update without restarting the OS or the app yet. */
export async function downloadDesktopUpdate(
  update: Update,
  onProgress: (event: DownloadEvent) => void,
): Promise<void> {
  await update.downloadAndInstall(onProgress);
}

/** Relaunch AskOrAct Desktop only so the staged update can finish applying. */
export async function relaunchDesktopApp(): Promise<void> {
  await relaunch();
}

/** @deprecated Prefer downloadDesktopUpdate + relaunchDesktopApp for restart UX. */
export async function installDesktopUpdate(
  update: Update,
  onProgress: (event: DownloadEvent) => void,
): Promise<void> {
  await downloadDesktopUpdate(update, onProgress);
  await relaunchDesktopApp();
}

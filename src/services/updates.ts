import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";

export async function checkForDesktopUpdate(): Promise<Update | null> {
  if (!isTauri()) {
    return null;
  }
  return check({ timeout: 15_000 });
}

export async function installDesktopUpdate(
  update: Update,
  onProgress: (event: DownloadEvent) => void,
): Promise<void> {
  await update.downloadAndInstall(onProgress);
  await relaunch();
}

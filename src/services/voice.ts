import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { VoiceUpdate } from "../types/voice";
import {
  getWhisperModelStatus,
  installWhisperModel,
  type WhisperModelStatus,
} from "./whisperModel";

export async function subscribeToVoiceUpdates(
  onUpdate: (update: VoiceUpdate) => void,
): Promise<UnlistenFn | undefined> {
  if (!isTauri()) {
    return undefined;
  }

  return listen<VoiceUpdate>("voice-update", (event) => onUpdate(event.payload));
}

export async function startVoiceCapture(): Promise<void> {
  if (!isTauri()) {
    throw new Error("desktop_only");
  }
  await invoke("start_voice_capture");
}

export async function hasLocalWhisperModel(): Promise<boolean> {
  const status = await getWhisperModelStatus();
  return status.installed;
}

export async function installLocalWhisperModel(): Promise<WhisperModelStatus> {
  return installWhisperModel();
}

export async function stopVoiceCapture(): Promise<void> {
  if (!isTauri()) {
    throw new Error("desktop_only");
  }
  await invoke("stop_voice_capture");
}

import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AudioDiagnostics,
  VoiceHeardEvent,
  VoiceLevelUpdate,
  VoiceUpdate,
} from "../types/voice";
import {
  getWhisperModelStatus,
  installWhisperModel,
  type WhisperModelStatus,
} from "./whisperModel";
import type { SpeechInputModel } from "./modelPreferences";
import type { SpeechLanguage } from "./speechLanguage";

export async function subscribeToVoiceUpdates(
  onUpdate: (update: VoiceUpdate) => void,
): Promise<UnlistenFn | undefined> {
  if (!isTauri()) {
    return undefined;
  }

  return listen<VoiceUpdate>("voice-update", (event) => onUpdate(event.payload));
}

export async function subscribeToVoiceLevels(
  onLevel: (level: VoiceLevelUpdate) => void,
): Promise<UnlistenFn | undefined> {
  if (!isTauri()) {
    return undefined;
  }

  return listen<VoiceLevelUpdate>("voice-level", (event) => onLevel(event.payload));
}

/** Speech heard while waiting for the wake phrase that did not match it. */
export async function subscribeToVoiceHeard(
  onHeard: (event: VoiceHeardEvent) => void,
): Promise<UnlistenFn | undefined> {
  if (!isTauri()) {
    return undefined;
  }

  return listen<VoiceHeardEvent>("voice-heard", (event) => onHeard(event.payload));
}

export async function startVoiceCapture(
  speechInputModel: SpeechInputModel = "whisper-tiny",
  speechLanguage: SpeechLanguage = "en",
): Promise<void> {
  if (!isTauri()) {
    throw new Error("desktop_only");
  }
  await invoke("start_voice_capture", { speechInputModel, speechLanguage });
}

export async function startWakeListening(
  wakePhrase?: string,
  speechInputModel: SpeechInputModel = "whisper-tiny",
  speechLanguage: SpeechLanguage = "en",
): Promise<void> {
  if (!isTauri()) {
    return;
  }
  await invoke("start_wake_listening", {
    wakePhrase: wakePhrase ?? null,
    speechInputModel,
    speechLanguage,
  });
}

export async function setSpeechInputPreferences(
  speechInputModel: SpeechInputModel,
  speechLanguage: SpeechLanguage,
): Promise<void> {
  if (!isTauri()) {
    return;
  }
  await invoke("set_speech_input_preferences", {
    speechInputModel,
    speechLanguage,
  });
}

export async function stopWakeListening(): Promise<void> {
  if (!isTauri()) {
    return;
  }
  await invoke("stop_wake_listening");
}

export async function setWakePaused(paused: boolean): Promise<void> {
  if (!isTauri()) {
    return;
  }
  await invoke("set_wake_paused", { paused });
}

export async function getAudioDiagnostics(): Promise<AudioDiagnostics | null> {
  if (!isTauri()) {
    return null;
  }
  return invoke<AudioDiagnostics>("get_audio_diagnostics");
}

export async function openPrivacySettings(
  target: "camera" | "microphone",
): Promise<void> {
  if (!isTauri()) {
    return;
  }
  await invoke("open_privacy_settings", { target });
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

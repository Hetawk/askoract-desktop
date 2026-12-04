import { invoke, isTauri } from "@tauri-apps/api/core";
import type { SparkVoice } from "./modelPreferences";

export type SparkVoiceModels = {
  speechToText: string;
  textToSpeech: string;
  voices: SparkVoice[];
};

export async function getSparkVoiceModels(): Promise<SparkVoiceModels> {
  if (!isTauri()) {
    throw new Error("desktop_only");
  }
  return invoke<SparkVoiceModels>("get_spark_voice_models");
}

export async function synthesizeSparkSpeech(
  text: string,
  voice: string,
): Promise<Uint8Array> {
  if (!isTauri()) {
    throw new Error("desktop_only");
  }
  const audio = await invoke<number[]>("synthesize_spark_speech", { text, voice });
  return Uint8Array.from(audio);
}

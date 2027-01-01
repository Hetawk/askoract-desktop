// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_MODEL_STORAGE_KEY,
  DEFAULT_CHAT_MODEL,
  persistChatModel,
  persistSpeechInputModel,
  persistSpeechOutputEngine,
  persistSpeechOutputVoice,
  persistSystemSpeechVoice,
  readStoredChatModel,
  readStoredSpeechInputModel,
  readStoredSpeechOutputEngine,
  readStoredSpeechOutputVoice,
  readStoredSystemSpeechVoice,
  SPEECH_INPUT_MODEL_STORAGE_KEY,
  SPEECH_OUTPUT_ENGINE_STORAGE_KEY,
  SPEECH_OUTPUT_VOICE_STORAGE_KEY,
  SYSTEM_SPEECH_VOICE_STORAGE_KEY,
} from "./modelPreferences";

describe("model preferences", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };

  beforeEach(() => {
    values.clear();
    vi.stubGlobal("localStorage", storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the default chat model for unsupported stored values", () => {
    values.set(CHAT_MODEL_STORAGE_KEY, "not a model id!");

    expect(readStoredChatModel()).toBe(DEFAULT_CHAT_MODEL);
  });

  it("persists and restores the selected model and system voice", () => {
    persistChatModel("qwen3-32b");
    persistSystemSpeechVoice("voice-en-us");

    expect(readStoredChatModel()).toBe("qwen3-32b");
    expect(values.get(SYSTEM_SPEECH_VOICE_STORAGE_KEY)).toBe("voice-en-us");
    expect(readStoredSystemSpeechVoice()).toBe("voice-en-us");
  });

  it("persists Spark speech recognition and synthesis selections", () => {
    persistSpeechInputModel("whisper-base-spark");
    persistSpeechOutputEngine("kokoro-spark");
    persistSpeechOutputVoice("af_heart");

    expect(readStoredSpeechInputModel()).toBe("whisper-base-spark");
    expect(readStoredSpeechOutputEngine()).toBe("kokoro-spark");
    expect(readStoredSpeechOutputVoice()).toBe("af_heart");
    expect(values.get(SPEECH_INPUT_MODEL_STORAGE_KEY)).toBe("whisper-base-spark");
    expect(values.get(SPEECH_OUTPUT_ENGINE_STORAGE_KEY)).toBe("kokoro-spark");
    expect(values.get(SPEECH_OUTPUT_VOICE_STORAGE_KEY)).toBe("af_heart");
  });
});

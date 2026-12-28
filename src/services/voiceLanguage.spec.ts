import { describe, expect, it } from "vitest";
import {
  pickSparkVoice,
  speechLanguageForLocale,
  sparkVoiceMatchesLanguage,
  systemVoiceMatchesLanguage,
} from "./voiceLanguage";

const voices = [
  { id: "af_heart", language: "American English" },
  { id: "bf_emma", language: "British English" },
  { id: "zf_xiaoxiao", language: "Mandarin Chinese" },
];

describe("voice language matching", () => {
  it("knows which Kokoro voices speak which language", () => {
    expect(sparkVoiceMatchesLanguage("zf_xiaoxiao", "zh-CN")).toBe(true);
    expect(sparkVoiceMatchesLanguage("af_heart", "zh-CN")).toBe(false);
    expect(sparkVoiceMatchesLanguage("bf_emma", "en")).toBe(true);
  });

  it("switches to a Mandarin voice for Chinese and back for English", () => {
    expect(pickSparkVoice(voices, "zh-CN", "af_heart")).toBe("zf_xiaoxiao");
    expect(pickSparkVoice(voices, "en", "zf_xiaoxiao")).toBe("af_heart");
    expect(pickSparkVoice(voices, "en", "bf_emma")).toBe("bf_emma");
  });

  it("returns null when the service has no voice for the language", () => {
    expect(pickSparkVoice(voices.slice(0, 2), "zh-CN", "af_heart")).toBeNull();
    expect(pickSparkVoice([], "en", "af_heart")).toBeNull();
  });

  it("matches system voices by language tag", () => {
    expect(systemVoiceMatchesLanguage("zh-CN", "zh-CN")).toBe(true);
    expect(systemVoiceMatchesLanguage("zh-TW", "zh-CN")).toBe(true);
    expect(systemVoiceMatchesLanguage("en-US", "zh-CN")).toBe(false);
    expect(systemVoiceMatchesLanguage(undefined, "en")).toBe(false);
  });

  it("maps the screen language to a speech language", () => {
    expect(speechLanguageForLocale("zh-CN")).toBe("zh-CN");
    expect(speechLanguageForLocale("en")).toBe("en");
  });
});

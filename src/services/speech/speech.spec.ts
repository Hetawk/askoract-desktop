import { describe, expect, it } from "vitest";
import { SPEECH_ENGINES, resolveSpeechEngine } from "./engines";
import { pickSystemVoice } from "./systemVoice";

const voice = (name: string, lang: string, extra = {}) => ({
  voiceURI: name,
  name,
  lang,
  localService: true,
  ...extra,
});

describe("speech engine choice", () => {
  it("auto takes the best engine that is available", () => {
    expect(SPEECH_ENGINES[0]).toBe("kokoro-spark");
    expect(resolveSpeechEngine("auto", { "kokoro-spark": true, system: true })).toBe("kokoro-spark");
    expect(resolveSpeechEngine("auto", { "kokoro-spark": false, system: true })).toBe("system");
    expect(resolveSpeechEngine("auto", { "kokoro-spark": false, system: false })).toBeNull();
  });

  it("never swaps a specific choice for another voice", () => {
    expect(resolveSpeechEngine("kokoro-spark", { "kokoro-spark": false, system: true })).toBeNull();
    expect(resolveSpeechEngine("system", { "kokoro-spark": true, system: true })).toBe("system");
  });
});

describe("system voice choice", () => {
  const mac = [
    voice("Albert", "en-US"),
    voice("Bahh", "en-US"),
    voice("Eddy (Chinese (China mainland))", "zh-CN"),
    voice("Samantha", "en-US"),
    voice("Daniel", "en-GB"),
    voice("Tingting", "zh-CN"),
    voice("Meijia", "zh-TW"),
    voice("Thomas", "fr-FR"),
  ];

  it("picks a natural voice in the right language, never a novelty voice", () => {
    expect(pickSystemVoice(mac, "en")?.name).toBe("Samantha");
    expect(pickSystemVoice(mac, "zh-CN")?.name).toBe("Tingting");
    expect(pickSystemVoice(mac, "fr")?.name).toBe("Thomas");
  });

  it("prefers enhanced voices and is the same every time", () => {
    const voices = [voice("Samantha", "en-US"), voice("Ava (Premium)", "en-US")];
    expect(pickSystemVoice(voices, "en")?.name).toBe("Ava (Premium)");
    expect(pickSystemVoice([...voices].reverse(), "en")?.name).toBe("Ava (Premium)");
  });

  it("handles Windows and Linux voice names", () => {
    const voices = [
      voice("Microsoft David - English (United States)", "en-US"),
      voice("Microsoft Aria Online (Natural) - English (United States)", "en-US"),
      voice("Microsoft Huihui - Chinese (Simplified, PRC)", "zh-CN"),
      voice("Google 普通话（中国大陆）", "zh-CN", { localService: false }),
    ];
    expect(pickSystemVoice(voices, "en")?.name).toContain("Aria");
    expect(pickSystemVoice(voices, "zh-CN")?.name).toContain("Huihui");
  });

  it("returns null instead of a wrong-language or novelty voice", () => {
    expect(pickSystemVoice([voice("Samantha", "en-US")], "zh-CN")).toBeNull();
    expect(pickSystemVoice([voice("Bells", "en-US"), voice("Fred", "en-US")], "en")).toBeNull();
    expect(pickSystemVoice([], "en")).toBeNull();
  });
});

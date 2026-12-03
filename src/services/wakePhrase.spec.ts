// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WAKE_PHRASE } from "../config/wake";
import {
  normalizeForWakeMatch,
  transcriptContainsWakePhrase,
  WakePhraseListener,
  wakeSpeechAvailability,
  type SpeechRecognitionLike,
} from "./wakePhrase";

describe("wake phrase matching", () => {
  it("normalizes punctuation and case", () => {
    expect(normalizeForWakeMatch("Hey, Acuract!")).toBe("hey acuract");
  });

  it("detects the default wake phrase and pronunciation variants", () => {
    expect(
      transcriptContainsWakePhrase("please wait hey acuract can you help", DEFAULT_WAKE_PHRASE),
    ).toBe(true);
    expect(transcriptContainsWakePhrase("Hey a cure act, what should we check?", DEFAULT_WAKE_PHRASE)).toBe(
      true,
    );
    expect(transcriptContainsWakePhrase("Hey accurate", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("Hello Acuract", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("Acuract", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("hello there", DEFAULT_WAKE_PHRASE)).toBe(false);
  });

  it("accepts pronunciation-style splits from branding notes", () => {
    expect(transcriptContainsWakePhrase("Hey uh cure act", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("Hey ah cure act", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("hey a cur act", DEFAULT_WAKE_PHRASE)).toBe(true);
    expect(transcriptContainsWakePhrase("hi accurate", DEFAULT_WAKE_PHRASE)).toBe(true);
  });

  it("does not wake on ordinary conversation or silence phantoms", () => {
    for (const heard of [
      "Thank you.",
      "See you next time.",
      "He acts in the play.",
      "Hey, how are you doing today?",
      "Hey doctor, please review this.",
      "That answer is accurate.",
      "Hey AskOrAct",
    ]) {
      expect(transcriptContainsWakePhrase(heard, DEFAULT_WAKE_PHRASE)).toBe(false);
    }
  });

  it("reports speech API availability without throwing", () => {
    expect(["available", "unsupported"]).toContain(wakeSpeechAvailability());
  });
});

describe("WakePhraseListener status stability", () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window, "SpeechRecognition");
    Reflect.deleteProperty(window, "webkitSpeechRecognition");
  });

  it("does not report unarmed on engine pause while still intending to listen", () => {
    vi.useFakeTimers();
    const instances: SpeechRecognitionLike[] = [];

    class FakeRecognition implements SpeechRecognitionLike {
      continuous = false;
      interimResults = false;
      lang = "";
      maxAlternatives = 1;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = vi.fn(() => {
        /* started */
      });
      stop = vi.fn();
      abort = vi.fn();

      constructor() {
        instances.push(this);
      }
    }

    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      writable: true,
      value: FakeRecognition,
    });

    const statuses: boolean[] = [];
    const listener = new WakePhraseListener({
      phrase: DEFAULT_WAKE_PHRASE,
      onWake: () => undefined,
      onStatus: (listening) => {
        statuses.push(listening);
      },
    });

    expect(listener.start()).toBe(true);
    expect(statuses).toEqual([true]);
    expect(instances).toHaveLength(1);

    // Simulate the browser pausing continuous recognition.
    instances[0].onend?.();
    expect(statuses).toEqual([true]);

    vi.advanceTimersByTime(250);
    expect(instances).toHaveLength(2);
    expect(statuses).toEqual([true, true]);

    listener.stop();
    expect(statuses[statuses.length - 1]).toBe(false);
  });

  it("stops restarting after a persistent network engine error", () => {
    vi.useFakeTimers();
    const instances: SpeechRecognitionLike[] = [];

    class FakeRecognition implements SpeechRecognitionLike {
      continuous = false;
      interimResults = false;
      lang = "";
      maxAlternatives = 1;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = vi.fn(() => {
        /* started */
      });
      stop = vi.fn();
      abort = vi.fn();

      constructor() {
        instances.push(this);
      }
    }

    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      writable: true,
      value: FakeRecognition,
    });

    const errors: string[] = [];
    const statuses: boolean[] = [];
    const listener = new WakePhraseListener({
      phrase: DEFAULT_WAKE_PHRASE,
      onWake: () => undefined,
      onError: (message) => {
        errors.push(message);
      },
      onStatus: (listening) => {
        statuses.push(listening);
      },
    });

    expect(listener.start()).toBe(true);
    instances[0].onerror?.({ error: "network" });
    instances[0].onend?.();
    vi.advanceTimersByTime(500);

    expect(errors.some((msg) => /network/i.test(msg))).toBe(true);
    expect(instances).toHaveLength(1);
    expect(statuses[statuses.length - 1]).toBe(false);
  });
});

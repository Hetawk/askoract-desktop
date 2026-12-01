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
    expect(normalizeForWakeMatch("Hey, AskOrAct!")).toBe("hey askoract");
  });

  it("detects the default wake phrase in continuous speech", () => {
    expect(
      transcriptContainsWakePhrase("please wait hey askoract can you help", DEFAULT_WAKE_PHRASE),
    ).toBe(true);
    expect(transcriptContainsWakePhrase("hello there", DEFAULT_WAKE_PHRASE)).toBe(false);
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
});

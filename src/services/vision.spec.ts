import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NO_VISION_MODEL,
  fetchVisionStatus,
  requestPictureDescription,
  splitPictureDataUrl,
} from "./vision";

const DATA_URL = "data:image/jpeg;base64,/9j/4AAQ";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe("vision service", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads status and treats failures as unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json({ configured: true, reachable: false, model: "m" })),
    );
    expect(await fetchVisionStatus()).toEqual({
      configured: true,
      reachable: false,
      model: "m",
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await fetchVisionStatus()).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({}, 404)));
    expect(await fetchVisionStatus()).toBeNull();
  });

  it("accepts only camera image data URLs", () => {
    expect(splitPictureDataUrl(DATA_URL)).toEqual({
      mimeType: "image/jpeg",
      base64: "/9j/4AAQ",
    });
    expect(splitPictureDataUrl("data:text/html;base64,AAAA")).toBeNull();
    expect(splitPictureDataUrl("https://example.com/a.jpg")).toBeNull();
  });

  it("posts one picture to the loopback API and returns the description", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      json({ description: " A desk. ", model: "qwen3-vl-30b", recommend_not_execute: true }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await requestPictureDescription(DATA_URL, " 这是什么？ ", "zh-CN");
    expect(result).toEqual({ description: "A desk.", model: "qwen3-vl-30b" });
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8765/v1/vision/describe");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body).toMatchObject({
      image_base64: "/9j/4AAQ",
      mime_type: "image/jpeg",
      question: "这是什么？",
      language: "zh-CN",
      confirmed_non_sensitive: true,
    });
  });

  it("reports no vision model instead of inventing an answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json({ detail: "No vision model is running." }, 503)),
    );
    await expect(requestPictureDescription(DATA_URL, "", "en")).rejects.toThrow(
      NO_VISION_MODEL,
    );
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(requestPictureDescription(DATA_URL, "", "en")).rejects.toThrow(
      NO_VISION_MODEL,
    );
  });

  it("rejects replies without the recommend-only marker or text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json({ description: "x", model: "m" })),
    );
    await expect(requestPictureDescription(DATA_URL, "", "en")).rejects.toThrow(
      "vision_failed",
    );
    await expect(requestPictureDescription("nope", "", "en")).rejects.toThrow(
      "invalid_picture",
    );
  });
});

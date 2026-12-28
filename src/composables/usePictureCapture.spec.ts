import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ status: vi.fn(), describe: vi.fn() }));
vi.mock("../services/vision", () => ({
  NO_VISION_MODEL: "no_vision_model",
  fetchVisionStatus: mocks.status,
  requestPictureDescription: mocks.describe,
}));

import { usePictureCapture } from "./usePictureCapture";

const DATA_URL = "data:image/jpeg;base64,/9j/4AAQ";

describe("usePictureCapture", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.status.mockResolvedValue({ configured: true, reachable: true, model: "m" });
  });

  it("goes from preview to attached, and retake clears everything", () => {
    const picture = usePictureCapture(() => "en");
    picture.onCaptured(DATA_URL);
    expect(picture.stage.value).toBe("preview");
    picture.usePicture();
    expect(picture.stage.value).toBe("attached");
    picture.removePicture();
    expect(picture.dataUrl.value).toBe("");
    expect(mocks.describe).not.toHaveBeenCalled();
  });

  it("sends the picture only when asked, in the screen language", async () => {
    mocks.describe.mockResolvedValue({ description: "A desk.", model: "m" });
    const picture = usePictureCapture(() => "zh-CN");
    picture.onCaptured(DATA_URL);
    picture.usePicture();
    expect(mocks.describe).not.toHaveBeenCalled();
    await picture.ask("这是什么？");
    expect(mocks.describe).toHaveBeenCalledWith(DATA_URL, "这是什么？", "zh-CN");
    expect(picture.answer.value).toBe("A desk.");
    expect(picture.error.value).toBe("");
  });

  it("reports a missing model without an answer", async () => {
    mocks.describe.mockRejectedValue(new Error("no_vision_model"));
    const picture = usePictureCapture(() => "en");
    picture.onCaptured(DATA_URL);
    await picture.ask("");
    expect(picture.error.value).toBe("no_vision_model");
    expect(picture.answer.value).toBe("");
    expect(picture.asking.value).toBe(false);
  });

  it("drops a late answer after the picture was replaced", async () => {
    let finish: (value: { description: string; model: string }) => void = () => {};
    mocks.describe.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const picture = usePictureCapture(() => "en");
    picture.onCaptured(DATA_URL);
    const pending = picture.ask("");
    picture.onCaptured(DATA_URL);
    finish({ description: "old", model: "m" });
    await pending;
    expect(picture.answer.value).toBe("");
  });
});

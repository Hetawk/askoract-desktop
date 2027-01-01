import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchModelStatus,
  parseModelStatus,
  reachableAlternative,
  resolveChatModel,
  selectedModelUnreachable,
  stillConnecting,
  STARTUP_GRACE_MS,
} from "./modelStatus";

const payload = (reach8b: boolean, reach32b: boolean, external = false) => ({
  default_model: "qwen3-8b",
  external_model_enabled: external,
  models: [
    { id: "qwen3-8b", configured: true, reachable: reach8b },
    { id: "qwen3-32b", configured: true, reachable: reach32b },
  ],
});

describe("modelStatus", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses reachability and treats bad shapes as unknown", () => {
    const status = parseModelStatus(payload(true, false));
    expect(status?.reachable).toEqual({ "qwen3-8b": true, "qwen3-32b": false });
    expect(status?.sparkReachable).toBe(true);
    expect(status?.externalModelEnabled).toBe(false);
    expect(parseModelStatus({ models: "no" })).toBeNull();
    expect(parseModelStatus(null)).toBeNull();
  });

  it("does not count an unconfigured model as reachable", () => {
    const status = parseModelStatus({
      models: [{ id: "qwen3-8b", configured: false, reachable: true }],
    });
    expect(status?.sparkReachable).toBe(false);
  });

  it("returns null when the API is down or answers with an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await fetchModelStatus()).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));
    expect(await fetchModelStatus()).toBeNull();
  });

  it("reads the status from the loopback API only", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(payload(false, false))));
    vi.stubGlobal("fetch", fetchMock);
    const status = await fetchModelStatus();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8765/v1/feedback/models",
    );
    expect(status?.sparkReachable).toBe(false);
  });

  it("drops the paid endpoint unless the API host opted in", () => {
    const off = parseModelStatus(payload(true, false));
    const on = parseModelStatus(payload(true, false, true));
    expect(resolveChatModel("configured", off)).toBe("qwen3-8b");
    expect(resolveChatModel("configured", on)).toBe("configured");
    expect(resolveChatModel("configured", null)).toBe("configured");
    expect(resolveChatModel("qwen3-32b", off)).toBe("qwen3-32b");
  });

  it("drops a remembered model that is no longer offered", () => {
    const status = parseModelStatus(payload(true, false));
    expect(resolveChatModel("yi-1.5-9b", status)).toBe("qwen3-8b");
    expect(resolveChatModel("qwen3-32b", status)).toBe("qwen3-32b");
    expect(resolveChatModel("yi-1.5-9b", null)).toBe("yi-1.5-9b");
  });

  it("flags an unreachable selection and offers a model that answers", () => {
    const status = parseModelStatus(payload(true, false));
    expect(selectedModelUnreachable("qwen3-32b", status)).toBe(true);
    expect(reachableAlternative("qwen3-32b", status)).toBe("qwen3-8b");
    expect(selectedModelUnreachable("qwen3-8b", status)).toBe(false);
    expect(reachableAlternative("qwen3-8b", status)).toBeNull();
    expect(selectedModelUnreachable("qwen3-8b", null)).toBe(false);
    expect(
      reachableAlternative("qwen3-8b", parseModelStatus(payload(false, false))),
    ).toBeNull();
  });

  it("treats an unreachable model at start as still connecting, then as an error", () => {
    const down = parseModelStatus(payload(false, false));
    const up = parseModelStatus(payload(true, false));
    expect(stillConnecting("qwen3-8b", down, 2_000)).toBe(true);
    expect(stillConnecting("qwen3-8b", null, 2_000)).toBe(true);
    expect(stillConnecting("qwen3-8b", up, 2_000)).toBe(false);
    expect(stillConnecting("qwen3-8b", down, STARTUP_GRACE_MS + 1)).toBe(false);
  });
});

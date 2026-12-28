import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IdentityError,
  requestIdentityVerification,
} from "./identity";

const UNAVAILABLE = {
  ok: true,
  available: false,
  task: "identity_verification",
  reason: "identity_model_not_configured",
  identity: null,
  patient: null,
  message: "Face recognition is not connected.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 503): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("identity service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the fail-closed identity payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(UNAVAILABLE));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestIdentityVerification(
      "data:image/png;base64,ZmFjZQ==",
    );

    expect(result.available).toBe(false);
    expect(result.identity).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      image: { mime_type: "image/png", data_base64: "ZmFjZQ==" },
    });
  });

  it("throws for an invalid data URL", async () => {
    await expect(
      requestIdentityVerification("not-a-data-url"),
    ).rejects.toBeInstanceOf(IdentityError);
  });

  it("throws when the identity service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(
      requestIdentityVerification("data:image/png;base64,ZmFjZQ=="),
    ).rejects.toBeInstanceOf(IdentityError);
  });
});
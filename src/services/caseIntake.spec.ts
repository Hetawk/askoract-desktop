import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CaseIntakeError,
  submitCaseIntake,
} from "./caseIntake";

const ACCEPTED = {
  ok: true,
  accepted: true,
  stored: false,
  task: "case_intake",
  has_imaging: false,
  has_report_pdf: false,
  needs_clinician_review: true,
  analysis_available: false,
  reason: "analysis_model_not_configured",
  message: "Accepted.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 202): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("case intake service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts a text-only case and returns the accepted payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(ACCEPTED));
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitCaseIntake({
      reportText: "Synthetic demo report.",
      hasImaging: false,
    });

    expect(result.accepted).toBe(true);
    expect(result.stored).toBe(false);
    expect(result.needs_clinician_review).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      report_text: "Synthetic demo report.",
      has_imaging: false,
    });
  });

  it("posts a pathology PDF with metadata only", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ ...ACCEPTED, has_report_pdf: true }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitCaseIntake({
      reportText: "",
      hasImaging: false,
      reportPdf: { dataBase64: "JVBERi0xLjQ=", fileName: "pathology.pdf" },
    });

    expect(result.has_report_pdf).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      report_text: "",
      has_imaging: false,
      report_pdf: {
        mime_type: "application/pdf",
        data_base64: "JVBERi0xLjQ=",
        file_name: "pathology.pdf",
      },
    });
  });

  it("throws when the local service rejects the case", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "bad" }, 400)),
    );

    await expect(
      submitCaseIntake({ reportText: "", hasImaging: false }),
    ).rejects.toMatchObject({ code: "case_request_rejected" });
  });

  it("throws a typed error when the service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(
      submitCaseIntake({ reportText: "demo", hasImaging: false }),
    ).rejects.toBeInstanceOf(CaseIntakeError);
  });

  it("rejects an invalid accepted payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ accepted: true }, 202)),
    );

    await expect(
      submitCaseIntake({ reportText: "demo", hasImaging: false }),
    ).rejects.toMatchObject({ code: "case_service_invalid_response" });
  });
});
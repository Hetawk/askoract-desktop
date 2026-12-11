import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ReferralError,
  fetchOnDutyRoster,
  requestTriageSuggestion,
} from "./referrals";

const TRIAGE = {
  ok: true,
  triage_required: true,
  urgent: false,
  department: null,
  doctors: [],
  matched_terms: [],
  rule_id: "demo_keyword_v1",
  reason: "no_rule_match",
  message: "Please use the triage desk.",
  recommend_not_execute: true,
  clinical_readiness: false,
};

const ROSTER = {
  ok: true,
  demo: true,
  note: "Synthetic demo roster.",
  departments: [
    {
      id: "general",
      name: "General medicine",
      doctors: [
        { name: "Demo A", title: "Attending", room: "201", hours: "08:00-12:00" },
      ],
    },
  ],
  recommend_not_execute: true,
  clinical_readiness: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("referral service", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the report and returns a triage-only suggestion", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(TRIAGE));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestTriageSuggestion("demo report");

    expect(result.triage_required).toBe(true);
    expect(result.department).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ report_text: "demo report" });
  });

  it("loads the synthetic on-duty roster", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(ROSTER)));

    const roster = await fetchOnDutyRoster();

    expect(roster.demo).toBe(true);
    expect(roster.departments[0].doctors[0].name).toBe("Demo A");
  });

  it("maps a missing roster to a typed error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 503)));

    await expect(fetchOnDutyRoster()).rejects.toMatchObject({
      code: "referral_roster_unavailable",
    });
  });

  it("throws when the service is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(requestTriageSuggestion("demo")).rejects.toBeInstanceOf(
      ReferralError,
    );
  });
});
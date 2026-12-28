// @vitest-environment jsdom

import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchVisitByToken: vi.fn(),
  fetchVisitDetail: vi.fn(),
  fetchConnectors: vi.fn(),
}));
vi.mock("../../services/visits", async (original) => ({
  ...(await original<typeof import("../../services/visits")>()),
  fetchVisitByToken: api.fetchVisitByToken,
  fetchVisitDetail: api.fetchVisitDetail,
  fetchConnectors: api.fetchConnectors,
}));

import { mountWithI18n } from "../../i18n/testUtils";
import type { QueueVisit } from "../../services/visits";
import ConnectionsView from "./ConnectionsView.vue";
import IncomingPatientsView from "./IncomingPatientsView.vue";
import VisitCodes from "./VisitCodes.vue";

const id = (name: string) => `[data-testid="${name}"]`;
const visit = (extra: Partial<QueueVisit> = {}): QueueVisit => ({
  visitId: "11111111-1111-4111-8111-111111111111",
  visitNumber: "A-001",
  path: "hospital",
  visitType: "first",
  status: "waiting",
  problem: "Made-up: headache for two days",
  documentAnswer: null,
  imagingAnswer: null,
  createdAt: "2026-12-28T09:00:00+00:00",
  displayName: "Zhang W.",
  familyName: "Zhang",
  givenName: "Wei",
  birthDate: "1949-12-31",
  documentType: "resident_id",
  documentMasked: "••••002X",
  handoffStatus: "delivered",
  ...extra,
});

describe("incoming patients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.fetchVisitDetail.mockImplementation(async () => visit());
  });

  it("shows loading, an honest empty state and a database problem with retry", async () => {
    const loading = mountWithI18n(IncomingPatientsView, { props: { visits: [], state: "loading" } });
    expect(loading.find(id("incoming-loading")).exists()).toBe(true);
    const empty = mountWithI18n(IncomingPatientsView, { props: { visits: [], state: "ready" } });
    expect(empty.get(id("incoming-empty")).text()).toContain("Nobody has checked in today");
    const down = mountWithI18n(IncomingPatientsView, { props: { visits: [], state: "unavailable" } });
    await down.get(id("incoming-retry")).trigger("click");
    expect(down.emitted("retry")).toHaveLength(1);
  });

  it("lists the queue and shows a masked document, never the full number", async () => {
    const wrapper = mountWithI18n(IncomingPatientsView, {
      props: { visits: [visit(), visit({ visitId: "2", visitNumber: "R-001", path: "referral", visitType: null, status: "called" })], state: "ready" },
    });
    const items = wrapper.findAll(id("incoming-item"));
    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain("A-001");
    expect(items[0].text()).toContain("Zhang W.");
    expect(items[1].text()).toContain("Referral");
    // Details are fetched when the visit is opened, not carried by the list.
    expect(wrapper.find(id("incoming-detail-loading")).exists()).toBe(true);
    await flushPromises();
    expect(api.fetchVisitDetail).toHaveBeenCalledWith(visit().visitId);
    const detail = wrapper.get(id("incoming-detail")).text();
    expect(detail).toContain("Made-up: headache for two days");
    expect(detail).toContain("••••002X");
  });

  it("says so when a visit cannot be opened", async () => {
    api.fetchVisitDetail.mockRejectedValue(new Error("down"));
    const wrapper = mountWithI18n(IncomingPatientsView, { props: { visits: [visit()], state: "ready" } });
    await flushPromises();
    expect(wrapper.get(id("incoming-detail-failed")).text()).toContain("could not be opened");
  });

  it("changes the status with one click", async () => {
    const wrapper = mountWithI18n(IncomingPatientsView, { props: { visits: [visit()], state: "ready" } });
    await wrapper.get(id("incoming-set-called")).trigger("click");
    expect(wrapper.emitted("status")?.[0]).toEqual([visit().visitId, "called"]);
  });

  it("opens a visit from a scanned code and says when none matches", async () => {
    api.fetchVisitByToken.mockResolvedValueOnce(visit({ visitNumber: "B-004", visitId: "9" }));
    const wrapper = mountWithI18n(IncomingPatientsView, { props: { visits: [visit()], state: "ready" } });
    await wrapper.get(id("incoming-scan")).setValue("t".repeat(24));
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get(id("incoming-scan-message")).text()).toContain("B-004");
    expect(wrapper.get(id("incoming-detail")).text()).toContain("B-004");
    api.fetchVisitByToken.mockResolvedValueOnce(null);
    await wrapper.get(id("incoming-scan")).setValue("u".repeat(24));
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get(id("incoming-scan-message")).text()).toContain("No visit matches");
  });
});

describe("opening by visit number", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.fetchVisitDetail.mockImplementation(async (visitId: string) => visit({ visitId, visitNumber: visitId === "2" ? "R-001" : "A-001" }));
  });

  it("opens a listed visit typed in any case, without asking for a slip code", async () => {
    const wrapper = mountWithI18n(IncomingPatientsView, {
      props: { visits: [visit(), visit({ visitId: "2", visitNumber: "R-001" })], state: "ready" },
    });
    await wrapper.get(id("incoming-scan")).setValue("r001");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get(id("incoming-scan-message")).text()).toContain("R-001");
    expect(wrapper.get(id("incoming-detail")).text()).toContain("R-001");
    expect(api.fetchVisitByToken).not.toHaveBeenCalled();
  });

  it("says when no visit today has the number", async () => {
    const wrapper = mountWithI18n(IncomingPatientsView, { props: { visits: [visit()], state: "ready" } });
    await wrapper.get(id("incoming-scan")).setValue("Z-999");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.get(id("incoming-scan-message")).text()).toContain("No visit matches");
    expect(api.fetchVisitByToken).not.toHaveBeenCalled();
  });
});

describe("copying the visit number", () => {
  it("copies it with one click and says so", async () => {
    api.fetchVisitDetail.mockImplementation(async () => visit());
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const wrapper = mountWithI18n(IncomingPatientsView, { props: { visits: [visit()], state: "ready" } });
    await wrapper.get(id("incoming-copy-number")).trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith("A-001");
    expect(wrapper.get(id("incoming-copy-number")).text()).toContain("Copied");
  });
});

describe("connections and codes", () => {
  it("marks the hospital system as not connected and lists what it needs", async () => {
    api.fetchConnectors.mockResolvedValue([
      { id: "built_in_queue", connected: true, needs: [] },
      { id: "hospital_system", connected: false, needs: ["endpoint", "credentials", "message_format"] },
    ]);
    const wrapper = mountWithI18n(ConnectionsView);
    await flushPromises();
    expect(wrapper.get(id("connector-built_in_queue")).text()).toContain("Connected");
    const hospital = wrapper.get(id("connector-hospital_system")).text();
    expect(hospital).toContain("Not connected");
    expect(hospital).toContain("HL7 v2 or FHIR");
    expect(hospital).toContain("sends nothing");
  });

  it("draws a QR code for the opaque token", () => {
    const wrapper = mountWithI18n(VisitCodes, { props: { token: "t".repeat(24) } });
    expect(wrapper.get(id("visit-qr")).find("path").attributes("d")?.length).toBeGreaterThan(200);
    expect(wrapper.find(id("visit-barcode")).exists()).toBe(true);
  });
});

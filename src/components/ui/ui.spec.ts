// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../../i18n/testUtils";
import ConnectionChips from "./ConnectionChips.vue";
import ProgressBar from "./ProgressBar.vue";
import SkeletonLines from "./SkeletonLines.vue";
import SpinnerLabel from "./SpinnerLabel.vue";

describe("shared loading components", () => {
  it("spinner always carries a plain label", () => {
    const wrapper = mountWithI18n(SpinnerLabel, { props: { label: "Looking at the picture…" } });
    expect(wrapper.attributes("role")).toBe("status");
    expect(wrapper.text()).toBe("Looking at the picture…");
  });

  it("progress bar shows a clamped percentage to people and screen readers", () => {
    const wrapper = mountWithI18n(ProgressBar, { props: { value: 42.4, label: "Downloading model" } });
    const bar = wrapper.get('[role="progressbar"]');
    expect(bar.attributes("aria-valuenow")).toBe("42");
    expect(wrapper.text()).toContain("42%");
    const over = mountWithI18n(ProgressBar, { props: { value: 250, label: "x" } });
    expect(over.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("100");
    const bad = mountWithI18n(ProgressBar, { props: { value: Number.NaN, label: "x" } });
    expect(bad.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("0");
  });

  it("skeleton announces what is loading", () => {
    const wrapper = mountWithI18n(SkeletonLines, { props: { lines: 4, label: "Loading saved sessions" } });
    expect(wrapper.attributes("aria-label")).toBe("Loading saved sessions");
    expect(wrapper.findAll(".h-3\\.5")).toHaveLength(4);
  });
});

describe("connection chips", () => {
  const status = (model: boolean, configured: boolean, reachable: boolean) => ({
    model,
    database: { configured, reachable },
    vision: { configured: false, reachable: false },
  });

  it("says in words when the model and the database are connected", () => {
    const wrapper = mountWithI18n(ConnectionChips, { props: { status: status(true, true, true) } });
    expect(wrapper.get('[data-testid="connection-model"]').text()).toBe("Model ready");
    expect(wrapper.get('[data-testid="connection-database"]').text()).toBe("Database connected");
  });

  it("shows problems, an unset database and the checking state distinctly", () => {
    const down = mountWithI18n(ConnectionChips, { props: { status: status(false, true, false) } });
    expect(down.get('[data-testid="connection-model"]').attributes("data-tone")).toBe("down");
    expect(down.get('[data-testid="connection-database"]').text()).toBe("Database not reachable");
    const off = mountWithI18n(ConnectionChips, { props: { status: status(true, false, false) } });
    expect(off.get('[data-testid="connection-database"]').text()).toBe("Database not set up");
    const unknown = mountWithI18n(ConnectionChips, { props: { status: null } });
    expect(unknown.get('[data-testid="connection-model"]').text()).toBe("Model: checking");
  });
});

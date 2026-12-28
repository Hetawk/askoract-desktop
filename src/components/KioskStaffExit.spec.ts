// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import KioskStaffExit from "./KioskStaffExit.vue";
import CornerControls from "./shell/CornerControls.vue";

describe("kiosk staff exit", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("leaves on one click or Escape when not locked (development)", async () => {
    const wrapper = mountWithI18n(KioskStaffExit, {
      props: { holdMs: 0 },
      attachTo: document.body,
    });
    await wrapper.get('[data-testid="kiosk-exit"]').trigger("pointerdown");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(wrapper.emitted("exit")).toHaveLength(2);
    wrapper.unmount();
  });

  it("needs a full press-and-hold when locked", async () => {
    const wrapper = mountWithI18n(KioskStaffExit, {
      props: { holdMs: 1500 },
      attachTo: document.body,
    });
    const button = wrapper.get('[data-testid="kiosk-exit"]');
    await button.trigger("pointerdown");
    vi.advanceTimersByTime(700);
    await button.trigger("pointerup");
    vi.advanceTimersByTime(2000);
    expect(wrapper.emitted("exit")).toBeUndefined();
    // A plain tap is never silent: the hint appears at once and says what to do.
    expect(wrapper.get('[data-testid="kiosk-exit-hint"]').text()).toContain("hold this button for 2 seconds");

    await button.trigger("pointerdown");
    // While holding, the button itself shows progress and says to keep holding.
    expect(wrapper.find('[data-testid="kiosk-exit-ring"]').exists()).toBe(true);
    expect(button.text()).toContain("Keep holding");
    vi.advanceTimersByTime(1500);
    expect(wrapper.emitted("exit")).toHaveLength(1);
    wrapper.unmount();
  });

  it("also leaves after five quick taps, but not four or five slow ones", async () => {
    const wrapper = mountWithI18n(KioskStaffExit, {
      props: { holdMs: 2000 },
      attachTo: document.body,
    });
    const button = wrapper.get('[data-testid="kiosk-exit"]');
    const tap = async () => {
      await button.trigger("pointerdown");
      await button.trigger("pointerup");
    };
    for (let i = 0; i < 4; i += 1) await tap();
    expect(wrapper.emitted("exit")).toBeUndefined();
    vi.advanceTimersByTime(4000);
    for (let i = 0; i < 4; i += 1) await tap();
    expect(wrapper.emitted("exit")).toBeUndefined();
    await tap();
    expect(wrapper.emitted("exit")).toHaveLength(1);
    wrapper.unmount();
  });

  it("does not leave a locked kiosk on Escape; it shows the hint", async () => {
    const wrapper = mountWithI18n(KioskStaffExit, {
      props: { holdMs: 1500 },
      attachTo: document.body,
    });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted("exit")).toBeUndefined();
    expect(wrapper.find('[data-testid="kiosk-exit-hint"]').exists()).toBe(true);
    wrapper.unmount();
  });
});

describe("corner controls", () => {
  it("offers both languages and Help in one group", async () => {
    const wrapper = mountWithI18n(CornerControls, { props: { locale: "en" } });
    expect(wrapper.get('[data-testid="locale-en"]').attributes("aria-pressed")).toBe("true");
    await wrapper.get('[data-testid="locale-zh"]').trigger("click");
    await wrapper.get('[data-testid="corner-help"]').trigger("click");
    expect(wrapper.emitted("setLocale")?.[0]).toEqual(["zh-CN"]);
    expect(wrapper.emitted("help")).toHaveLength(1);
  });

  it("uses larger touch targets on the kiosk", () => {
    const wrapper = mountWithI18n(CornerControls, { props: { locale: "zh-CN", size: "kiosk" } });
    expect(wrapper.get('[data-testid="corner-help"]').classes()).toContain("min-h-12");
  });
});

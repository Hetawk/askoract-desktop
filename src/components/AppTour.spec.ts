// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { mountWithI18n } from "../i18n/testUtils";
import AppTour from "./AppTour.vue";
import SidebarNav from "./shell/SidebarNav.vue";

describe("new-user tour", () => {
  it("is hidden until opened", () => {
    const wrapper = mountWithI18n(AppTour, { props: { open: false } });
    expect(wrapper.find('[data-testid="app-tour"]').exists()).toBe(false);
  });

  it("steps with Next and Back, shows the count, and finishes", async () => {
    const wrapper = mountWithI18n(AppTour, { props: { open: true }, attachTo: document.body });
    expect(wrapper.get('[data-testid="tour-count"]').text()).toBe("Step 1 of 6");
    expect(wrapper.get('[data-testid="tour-back"]').attributes("disabled")).toBeDefined();
    await wrapper.get('[data-testid="tour-next"]').trigger("click");
    expect(wrapper.get('[data-testid="tour-count"]').text()).toBe("Step 2 of 6");
    await wrapper.get('[data-testid="tour-back"]').trigger("click");
    expect(wrapper.get('[data-testid="tour-count"]').text()).toBe("Step 1 of 6");
    for (let i = 0; i < 5; i += 1) {
      await wrapper.get('[data-testid="tour-next"]').trigger("click");
    }
    expect(wrapper.get('[data-testid="tour-next"]').text()).toBe("Finish");
    await wrapper.get('[data-testid="tour-next"]').trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(1);
    wrapper.unmount();
  });

  it("closes on Skip, the close button and Escape", async () => {
    const wrapper = mountWithI18n(AppTour, { props: { open: true }, attachTo: document.body });
    await wrapper.get('[data-testid="tour-skip"]').trigger("click");
    await wrapper.get('[data-testid="tour-close"]').trigger("click");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(wrapper.emitted("close")).toHaveLength(3);
    wrapper.unmount();
  });
});

describe("sidebar navigation", () => {
  it("marks the current view, switches views and collapses", async () => {
    const wrapper = mountWithI18n(SidebarNav, {
      props: { view: "conversation", collapsed: false, sessionCount: 3 },
    });
    expect(wrapper.get('[data-testid="nav-conversation"]').attributes("aria-current")).toBe("page");
    expect(wrapper.get('[data-testid="nav-sessions"]').text()).toContain("3");
    await wrapper.get('[data-testid="nav-sessions"]').trigger("click");
    expect(wrapper.emitted("update:view")?.[0]).toEqual(["sessions"]);
    await wrapper.get('[data-testid="nav-collapse"]').trigger("click");
    expect(wrapper.emitted("update:collapsed")?.[0]).toEqual([true]);
    await wrapper.get('[data-testid="nav-kiosk"]').trigger("click");
    expect(wrapper.emitted("openKiosk")).toHaveLength(1);
  });

  it("keeps accessible names when collapsed to icons", () => {
    const wrapper = mountWithI18n(SidebarNav, {
      props: { view: "sessions", collapsed: true, sessionCount: 0 },
    });
    expect(wrapper.get('[data-testid="nav-help"]').attributes("aria-label")).toBe("Help");
    expect(wrapper.get('[data-testid="nav-collapse"]').attributes("aria-label")).toBe("Expand sidebar");
  });
});

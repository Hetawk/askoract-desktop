import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1280x800", width: 1280, height: 800 },
  { name: "laptop-1024x700", width: 1024, height: 700 },
  { name: "narrow-900x640", width: 900, height: 640 },
  { name: "short-1280x600", width: 1280, height: 600 },
  { name: "compact-640x720", width: 640, height: 720 },
] as const;

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    return {
      scrollWidth: Math.max(doc.scrollWidth, body.scrollWidth),
      clientWidth: doc.clientWidth,
    };
  });
  expect(
    metrics.scrollWidth,
    `horizontal overflow: scrollWidth=${metrics.scrollWidth} clientWidth=${metrics.clientWidth}`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

async function assertCriticalRegions(page: Page) {
  await expect(page.getByTestId("app-header")).toBeVisible();
  await expect(page.getByTestId("language-switcher")).toBeVisible();
  await expect(page.getByTestId("talk")).toBeVisible();
  await expect(page.getByTestId("agent-status")).toBeVisible();
  await expect(page.getByTestId("transcript-panel")).toBeVisible();
  await expect(page.getByTestId("transcript-log")).toBeVisible();
  await expect(page.getByTestId("right-rail")).toBeVisible();
  await expect(page.getByTestId("voice-panel")).toBeVisible();
  await expect(
    page.getByTestId("start-camera").or(page.getByTestId("stop-camera")),
  ).toBeVisible();
  await expect(page.getByTestId("recommend-only-footer")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Response|回复/ })).toBeVisible();
}

test.describe("AskOrAct Desktop UI", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem("askoract.desktop.locale", "en");
      } catch {
        // ignore
      }
    });
    await page.goto("/");
  });

  test("language toggle switches EN ↔ ZH chrome strings", async ({ page }) => {
    await expect(page.getByTestId("talk")).toHaveText("Talk");
    await expect(page.getByTestId("transcript-empty")).toContainText("Hey AskOrAct");
    await expect(page.getByTestId("agent-status")).toContainText("Say Hey AskOrAct");
    await expect(page.getByTestId("recommend-only-footer")).toContainText("recommend-only");

    await page.getByTestId("locale-zh").click();

    await expect(page.getByTestId("talk")).toHaveText("说话");
    await expect(page.getByRole("heading", { name: "实时转写" })).toBeVisible();
    await expect(page.getByTestId("agent-status")).toContainText("请说 Hey AskOrAct");
    await expect(page.getByTestId("recommend-only-footer")).toContainText("仅建议");
    await expect(page.getByRole("tab", { name: "审阅" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "流程" })).toBeVisible();

    await page.getByTestId("locale-en").click();
    await expect(page.getByTestId("talk")).toHaveText("Talk");
    await expect(page.getByRole("heading", { name: "Live transcript" })).toBeVisible();
  });

  for (const vp of VIEWPORTS) {
    test(`responsive: no horizontal overflow + key regions at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertCriticalRegions(page);
      await assertNoHorizontalOverflow(page);

      // Side-by-side from lg (1024+); stacked below.
      const layout = page.getByTestId("app-layout");
      const box = await layout.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.width).toBeLessThanOrEqual(vp.width + 1);
        expect(box.height).toBeGreaterThan(80);
      }

      const geometry = await page.evaluate(() => {
        const transcript = document.querySelector("[data-testid='transcript-panel']");
        const rail = document.querySelector("[data-testid='right-rail']");
        if (!transcript || !rail) {
          return null;
        }
        const t = transcript.getBoundingClientRect();
        const r = rail.getBoundingClientRect();
        const sideBySide =
          Math.abs(t.top - r.top) < 48 && r.left >= t.right - 4;
        return { sideBySide, tTop: t.top, rTop: r.top, tRight: t.right, rLeft: r.left };
      });
      expect(geometry).not.toBeNull();
      if (vp.width >= 1024) {
        expect(geometry?.sideBySide).toBe(true);
      } else {
        expect(geometry?.sideBySide).toBe(false);
      }
    });
  }

  test("wake status label stays stable while idle (no thrashing)", async ({ page }) => {
    const status = page.getByTestId("agent-status");
    await expect(status).toContainText(/Say Hey AskOrAct|Thinking/);

    const samples: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      samples.push((await status.textContent())?.trim() ?? "");
      await page.waitForTimeout(120);
    }

    const unique = new Set(samples.filter(Boolean));
    // Idle chrome may briefly show Thinking during model check, then settle on wake prompt.
    expect(unique.size).toBeLessThanOrEqual(2);
    for (const label of unique) {
      expect(label).toMatch(/Say Hey AskOrAct|Thinking|请说 Hey AskOrAct|思考中/);
    }
    expect(samples.at(-1)).toMatch(/Say Hey AskOrAct|请说 Hey AskOrAct/);
  });
});

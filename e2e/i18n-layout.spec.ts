import { expect, test } from "@playwright/test";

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

  test("critical controls stay present at 1280×800 and a narrower width", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByTestId("language-switcher")).toBeVisible();
    await expect(page.getByTestId("talk")).toBeVisible();
    await expect(page.getByTestId("agent-status")).toBeVisible();
    await expect(page.getByTestId("start-camera").or(page.getByTestId("stop-camera"))).toBeVisible();
    await expect(page.getByTestId("recommend-only-footer")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Response" })).toBeVisible();

    await page.setViewportSize({ width: 900, height: 720 });
    await expect(page.getByTestId("talk")).toBeVisible();
    await expect(page.getByTestId("agent-status")).toBeVisible();
    await expect(page.getByTestId("language-switcher")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
  });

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

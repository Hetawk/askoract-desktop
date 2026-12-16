import { expect, test } from "@playwright/test";

// Load the same review entry on the existing Playwright Vite server, never the conversation root.
test.use({
  locale: "en-US",
  viewport: { width: 1280, height: 800 },
  contextOptions: { reducedMotion: "reduce" },
});

test("review stays local across keyboard navigation, language changes and reload", async ({ page }, info) => {
  const unexpected: string[] = [];
  page.on("pageerror", error => unexpected.push(error.message));
  page.on("request", request => {
    if (["fetch", "xhr", "media"].includes(request.resourceType())) unexpected.push(request.url());
  });
  await page.exposeFunction("reportReviewAccess", (kind: string) => unexpected.push(kind));
  await page.addInitScript(() => {
    const report: (kind: string) => void = Reflect.get(window, "reportReviewAccess");
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => report("capture"), enumerateDevices: () => report("devices") },
    });
    Object.assign(window, {
      __TAURI_INTERNALS__: { invoke: () => report("IPC") },
      SpeechRecognition: class { constructor() { report("speech"); } },
      webkitSpeechRecognition: class { constructor() { report("speech"); } },
    });
  });

  await page.goto("/src/review/index.html");
  await expect(page.getByText("Awaiting human review")).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous case" })).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "EN", exact: true })).toBeFocused();
  await page.screenshot({ path: info.outputPath("ask-en.png") });
  await page.getByRole("button", { name: "Review later" }).press("Enter");
  await page.getByRole("button", { name: "中文" }).click();
  await expect(page.getByRole("button", { name: "已标记复看", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("checkbox", { name: "只看引用" }).check();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("ask-zh-cited.png") });
  const next = page.getByRole("button", { name: "下一条" });
  for (const title of ["复诊类型", "影像附件缺失", "时长记录冲突"]) {
    await next.press("Enter");
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("待人工审阅")).toBeInViewport();
  }
  await expect(next).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Review later" })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(unexpected).toEqual([]);
});

test("review evidence reflows at a 200% equivalent viewport", async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto("/src/review/index.html");
  await page.getByRole("button", { name: /Conflicting durations/ }).click();
  await expect(page.getByText("Not three days. Three weeks.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("escalate-narrow.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
});

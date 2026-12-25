import { test, expect } from "@playwright/test";
for (const width of [375, 1360])
  test("plan and edit " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/?sample");
    await page.getByText("Explore India").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "test-results/home" + width + ".png",
      fullPage: true,
    });
    const check = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await check();
    await page.getByText("Jaipur").click();
    await page.getByText("Plan my trip").click();
    await expect(page.getByText("Save trip")).toBeVisible({ timeout: 18000 });
    await check();
    await page.getByText("Pin", { exact: true }).first().click();
    await click("Budget");
    await page.locator("input[type=number]").first().fill("123");
    await click("Save trip");
    await click("My trips");
    await click("Open");
    await expect(page.getByText("Unpin", { exact: true })).toBeVisible();
    await click("Budget");
    await expect(page.locator("input[type=number]").first()).toHaveValue("123");
    for (const n of [
      "Conditions",
      "Stays",
      "Local help",
      "Compare",
      "Packing",
      "AI usage",
    ]) {
      await click(n);
      await check();
    }
    await page.goto("/");
    await page.getByText("Welcome back.").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "test-results/login" + width + ".png" });
    await check();
  });

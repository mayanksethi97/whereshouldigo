import { test, expect } from "@playwright/test";
for (const width of [375, 1360])
  test("plan and edit " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/?sample");
    await page.getByText("Around the world").waitFor();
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
test("manual destination survives saving and refreshing on a phone", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 375, height: 810 });
  await page.goto("/?sample");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("+ Add a place");
  await page.getByPlaceholder("City or town name").fill("Kyoto");
  await page.getByLabel("Country or territory").selectOption("JP");
  await page.getByPlaceholder("35.68, 139.69").fill("35.012, 135.768");
  await page.screenshot({ path: "test-results/pin.png", fullPage: true });
  await click("Plan my trip");
  await expect(page.getByText(/Asia\/Tokyo/)).toBeVisible({ timeout: 20000 });
  await click("Save trip");
  await expect(page.getByText("Saved to My trips.")).toBeVisible();
  await click("My trips");
  await click("Open");
  await click("Refresh");
  await expect(page.getByText("Review changes")).toBeVisible({
    timeout: 20000,
  });
  await click("Apply changes");
  await expect(page.getByText(/Asia\/Tokyo/)).toBeVisible();
  await expect(page.getByText("Check your pin ↗")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
test("search qualified city name and choose correct match", async ({
  page,
}) => {
  await page.goto("/?sample");
  await page.getByPlaceholder("Search any city worldwide").fill("Paris, Texas");
  await page
    .locator(".results button")
    .filter({ hasText: "Texas" })
    .first()
    .click();
  await expect(page.getByPlaceholder("Search any city worldwide")).toHaveValue(
    "Paris, Lamar, Texas, United States",
  );
});
test("Shoja Kullu has real stay links, a nonzero editable estimate and weather location", async ({
  page,
}) => {
  test.setTimeout(55000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?sample");
  await page.getByPlaceholder("Search any city worldwide").fill("Shoja");
  await page
    .locator(".results button")
    .filter({ hasText: "Kullu" })
    .first()
    .click();
  await page.getByText("Plan my trip").click();
  await expect(page.getByText("Save trip")).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: "test-results/shoja.png", fullPage: true });
  await page.getByRole("button", { name: "Stays", exact: true }).click();
  await expect(
    page.getByText("The Hosteller Shoja", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Budget", exact: true }).click();
  await expect(page.locator("input[type=number]").first()).toHaveValue("2200");
  await page.getByRole("button", { name: "Conditions", exact: true }).click();
  await expect(page.getByText(/31.5589|31.5590/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

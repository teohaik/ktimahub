import { test, expect } from "@playwright/test";

// Crop column checkbox filter on the fields table (intents/fields-table-crop-filter.md).
// Read-only: works with whatever fields the test owner has, skips if there is nothing to filter.

const FILTER = /φίλτρο καλλιέργειας|filter by crop/i;

test.describe("Fields table — crop filter", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/el/fields");
    await page.waitForSelector("table tbody tr", { timeout: 15000 });
  });

  test("ticking a crop shows only fields with that crop, and clearing restores all", async ({ page }) => {
    const filterButton = page.locator("thead").getByRole("button", { name: FILTER });
    test.skip((await filterButton.count()) === 0, "test owner has fewer than two crop options");

    const rows = page.locator("table tbody tr:not([data-empty-state])");
    const total = await rows.count();

    await filterButton.click();
    const panel = page.getByRole("group", { name: FILTER });
    const first = panel.getByRole("checkbox").first();
    const cropLabel = (await panel.locator("label").first().innerText()).trim();
    await first.check();

    await expect(filterButton).toContainText("(1)");
    const filteredCount = await rows.count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThanOrEqual(total);
    // Crop is the 9th column; every visible row has the ticked crop
    const crops = await rows.locator("td:nth-child(9)").allInnerTexts();
    for (const c of crops) expect(c.trim()).toBe(cropLabel);
    await expect(page.locator("tfoot")).toContainText(`(${filteredCount})`);

    await panel.getByRole("button", { name: /καθαρισμός φίλτρου|clear filter/i }).click();
    await expect(rows).toHaveCount(total);
    await expect(filterButton).not.toContainText("(");
  });

  test("ticking two crops shows fields with either crop", async ({ page }) => {
    const filterButton = page.locator("thead").getByRole("button", { name: FILTER });
    test.skip((await filterButton.count()) === 0, "test owner has fewer than two crop options");

    await filterButton.click();
    const panel = page.getByRole("group", { name: FILTER });
    const boxes = panel.getByRole("checkbox");
    const labels = (await panel.locator("label").allInnerTexts()).map((l) => l.trim());
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await expect(filterButton).toContainText("(2)");

    const rows = page.locator("table tbody tr:not([data-empty-state])");
    const crops = await rows.locator("td:nth-child(9)").allInnerTexts();
    const allowed = new Set([labels[0], labels[1], "—"]);
    for (const c of crops) expect(allowed.has(c.trim())).toBe(true);

    // Esc closes the panel and keeps the filter
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(filterButton).toContainText("(2)");
  });
});

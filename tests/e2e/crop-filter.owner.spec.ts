import { test, expect, type APIRequestContext } from "@playwright/test";

// Crop column checkbox filter on the fields table (intents/fields-table-crop-filter.md).
// Creates two fields with different crops for the test owner and deletes them afterwards.

const FILTER = /φίλτρο καλλιέργειας|filter by crop/i;
const RUN = Date.now();
const NAME_A = `E2E Φίλτρο Α ${RUN}`;
const NAME_B = `E2E Φίλτρο Β ${RUN}`;

type Crop = { id: string; nameEl: string };
let cropA: Crop | undefined;
let cropB: Crop | undefined;
const created: string[] = [];

async function createField(request: APIRequestContext, name: string, kaekSuffix: string, cropId: string) {
  const res = await request.post("/api/fields", {
    data: { name, kaek: `E2E${RUN}${kaekSuffix}`, officialArea: 1000 },
  });
  expect(res.ok()).toBe(true);
  const field = await res.json();
  created.push(field.id);
  const put = await request.put(`/api/fields/${field.id}`, {
    data: { name, kaek: field.kaek, officialArea: 1000, cropId },
  });
  expect(put.ok()).toBe(true);
}

test.describe("Fields table — crop filter", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ request }) => {
    const res = await request.get("/api/crop-types");
    const crops: Crop[] = res.ok() ? await res.json() : [];
    [cropA, cropB] = crops;
    if (!cropA || !cropB) return;
    await createField(request, NAME_A, "A", cropA.id);
    await createField(request, NAME_B, "B", cropB.id);
  });

  test.afterAll(async ({ request }) => {
    await Promise.all(created.map((id) => request.delete(`/api/fields/${id}`)));
  });

  test.beforeEach(async ({ page }) => {
    test.skip(!cropA || !cropB, "needs at least two crop types");
    await page.goto("/el/fields");
    await page.waitForSelector("table tbody tr", { timeout: 15000 });
  });

  const rowFor = (page: import("@playwright/test").Page, name: string) =>
    page.locator("table tbody tr", { hasText: name });

  test("ticking a crop shows only fields with that crop, and clearing restores all", async ({ page }) => {
    const rows = page.locator("table tbody tr:not([data-empty-state])");
    const total = await rows.count();
    const filterButton = page.locator("thead").getByRole("button", { name: FILTER });

    await filterButton.click();
    const panel = page.getByRole("group", { name: FILTER });
    await panel.getByLabel(cropA!.nameEl, { exact: true }).check();

    await expect(filterButton).toContainText("(1)");
    await expect(rowFor(page, NAME_A)).toBeVisible();
    await expect(rowFor(page, NAME_B)).toHaveCount(0);
    // Every visible row has the ticked crop (crop is the 9th column)
    for (const c of await rows.locator("td:nth-child(9)").allInnerTexts()) {
      expect(c.trim()).toBe(cropA!.nameEl);
    }
    const filteredCount = await rows.count();
    await expect(page.locator("tfoot")).toContainText(`(${filteredCount})`);

    await panel.getByRole("button", { name: /καθαρισμός φίλτρου|clear filter/i }).click();
    await expect(rows).toHaveCount(total);
    await expect(filterButton).not.toContainText("(");
  });

  test("ticking two crops shows fields with either crop; Esc keeps the filter", async ({ page }) => {
    const filterButton = page.locator("thead").getByRole("button", { name: FILTER });
    await filterButton.click();
    const panel = page.getByRole("group", { name: FILTER });
    await panel.getByLabel(cropA!.nameEl, { exact: true }).check();
    await panel.getByLabel(cropB!.nameEl, { exact: true }).check();
    await expect(filterButton).toContainText("(2)");
    await expect(rowFor(page, NAME_A)).toBeVisible();
    await expect(rowFor(page, NAME_B)).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(filterButton).toContainText("(2)");
  });

  test("combines with the search", async ({ page }) => {
    await page.locator("thead").getByRole("button", { name: FILTER }).click();
    await page.getByRole("group", { name: FILTER }).getByLabel(cropB!.nameEl, { exact: true }).check();
    await page.keyboard.press("Escape");
    // Search for field A while only crop B is ticked → nothing
    await page.getByRole("searchbox").fill(NAME_A);
    await expect(rowFor(page, NAME_A)).toHaveCount(0);
    await page.getByRole("searchbox").fill(NAME_B);
    await expect(rowFor(page, NAME_B)).toBeVisible();
  });

  test("works at phone width from the toolbar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    const chip = page.getByRole("button", { name: FILTER }).first();
    await chip.click();
    await page.getByRole("group", { name: FILTER }).getByLabel(cropA!.nameEl, { exact: true }).check();
    await expect(chip).toContainText("(1)");
    await expect(page.getByText(NAME_A).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(NAME_B)).toHaveCount(0);
  });
});

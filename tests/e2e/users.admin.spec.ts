import { test, expect } from "@playwright/test";

// A random 9-digit number with a correct ΑΦΜ check digit, so each run uses a fresh one.
function randomAfm(): string {
  const body = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10));
  body[0] = 9; // avoid leading zeros / 000000000
  const sum = body.reduce((s, d, i) => s + d * 2 ** (8 - i), 0);
  return body.join("") + String((sum % 11) % 10);
}

const RUN = Date.now();
const LAST = `Δοκιμαστικός${RUN}`;
const FIRST = "Ενοικιαστής";
const AFM = randomAfm();

test.describe("Admin — people without a login", () => {
  test.describe.configure({ mode: "serial" });

  test.afterAll(async ({ request }) => {
    const res = await request.get("/api/users");
    if (!res.ok()) return;
    const users: { id: string; lastName: string | null }[] = await res.json();
    await Promise.all(
      users
        .filter((u) => u.lastName?.startsWith("Δοκιμαστικός"))
        .map((u) => request.delete(`/api/users/${u.id}`))
    );
  });

  test("add form shows details and access sections", async ({ page }) => {
    await page.goto("/el/users");
    await page.getByRole("button", { name: /προσθήκη προσώπου|add person/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("input[name=firstName]")).toBeVisible();
    await expect(dialog.locator("input[name=afm]")).toBeVisible();
    await expect(dialog.getByLabel(/χωρίς λογαριασμό|no account/i)).toBeChecked();
    // Email is optional while "no account" is selected
    await expect(dialog.locator("input[name=email]")).not.toHaveAttribute("required", "");
    await dialog.getByLabel(/αποστολή πρόσκλησης|send email invitation/i).check();
    await expect(dialog.locator("input[name=email]")).toHaveAttribute("required", "");
  });

  test("rejects an invalid ΑΦΜ", async ({ page }) => {
    await page.goto("/el/users");
    await page.getByRole("button", { name: /προσθήκη προσώπου|add person/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("input[name=afm]").fill("123456789");
    await expect(dialog.getByText(/ο αφμ δεν είναι έγκυρος/i)).toBeVisible();
  });

  test("adds a leaseholder with no account and no email", async ({ page }) => {
    await page.goto("/el/users");
    await page.getByRole("button", { name: /προσθήκη προσώπου|add person/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(LAST);
    await dialog.locator("input[name=fatherName]").fill("Ιωάννης");
    await dialog.locator("input[name=afm]").fill(AFM);
    await dialog.locator("input[name=birthDate]").fill("1950-01-31");
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();

    const row = page.getByRole("row", { name: new RegExp(LAST) });
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row.getByText(AFM)).toBeVisible();
    await expect(row.getByText(/χωρίς λογαριασμό/i)).toBeVisible();
    await expect(row.getByRole("button", { name: /αποστολή πρόσκλησης/i })).toBeVisible();
  });

  test("rejects a duplicate ΑΦΜ", async ({ page }) => {
    await page.goto("/el/users");
    await expect(page.getByRole("row", { name: new RegExp(LAST) })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /προσθήκη προσώπου|add person/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(`${LAST}Β`);
    await dialog.locator("input[name=afm]").fill(AFM);
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();
    await expect(dialog.getByText(/ήδη καταχωρημένος/i)).toBeVisible({ timeout: 10000 });
  });
});

import { test, expect, type Page, type Browser } from "@playwright/test";

// People without a login (intents/people-without-login.md).
// Runs against a real database: every person created here has a last name starting
// with TEST_PREFIX and is deleted in afterAll. No test sends a real invitation email.

const TEST_PREFIX = "Δοκιμαστικός";
const RUN = Date.now();
const LAST = `${TEST_PREFIX}${RUN}`;
const FIRST = "Ενοικιαστής";
const LOGIN_LAST = `${TEST_PREFIX}Login${RUN}`;
const LOGIN_EMAIL = `e2e-leaseholder-${RUN}@example.com`;
const LOGIN_PASSWORD = `E2e-pass-${RUN}`;

// A random 9-digit number with a correct ΑΦΜ check digit, so each run uses a fresh one.
function randomAfm(): string {
  const body = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10));
  body[0] = 9; // avoid leading zeros / 000000000
  const sum = body.reduce((s, d, i) => s + d * 2 ** (8 - i), 0);
  return body.join("") + String((sum % 11) % 10);
}
const AFM = randomAfm();

const ADD_BUTTON = /προσθήκη προσώπου|add person/i;

async function openAddForm(page: Page) {
  await page.goto("/el/users");
  await page.getByRole("button", { name: ADD_BUTTON }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("input[name=firstName]")).toBeVisible({ timeout: 10000 });
  return dialog;
}

function personRow(page: Page, lastName: string) {
  return page.getByRole("row", { name: new RegExp(lastName) });
}

async function loginAs(browser: Browser, email: string, password: string) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/el/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /σύνδεση με email|sign in with email/i }).click();
  return { context, page };
}

test.describe("Admin — people without a login", () => {
  test.describe.configure({ mode: "serial" });

  test.afterAll(async ({ request }) => {
    const res = await request.get("/api/users");
    if (!res.ok()) return;
    const users: { id: string; lastName: string | null }[] = await res.json();
    await Promise.all(
      users
        .filter((u) => u.lastName?.startsWith(TEST_PREFIX))
        .map((u) => request.delete(`/api/users/${u.id}`))
    );
  });

  test("add form shows details and access sections", async ({ page }) => {
    const dialog = await openAddForm(page);
    for (const name of ["lastName", "fatherName", "motherName", "afm", "idCardNumber", "birthDate"]) {
      await expect(dialog.locator(`input[name=${name}]`)).toBeVisible();
    }
    await expect(dialog.getByLabel(/χωρίς λογαριασμό/i)).toBeChecked();
    await expect(dialog.getByLabel(/^ενοικιαστής$/i)).toBeChecked();
    // Email is optional and there is no password while "no account" is selected
    await expect(dialog.locator("input[name=email]")).not.toHaveAttribute("required", "");
    await expect(dialog.locator("input[name=password]")).toHaveCount(0);
  });

  test("invitation option makes email required; password option adds a password field", async ({ page }) => {
    const dialog = await openAddForm(page);
    await dialog.getByLabel(/αποστολή πρόσκλησης/i).check();
    await expect(dialog.locator("input[name=email]")).toHaveAttribute("required", "");
    await expect(dialog.getByRole("button", { name: /αποθήκευση και αποστολή/i })).toBeVisible();

    await dialog.getByLabel(/ορισμός κωδικού τώρα/i).check();
    await expect(dialog.locator("input[name=email]")).toHaveAttribute("required", "");
    await expect(dialog.locator("input[name=password]")).toBeVisible();
  });

  test("rejects an invalid ΑΦΜ", async ({ page }) => {
    const dialog = await openAddForm(page);
    await dialog.locator("input[name=afm]").fill("123456789");
    await expect(dialog.getByText(/ο αφμ δεν είναι έγκυρος/i)).toBeVisible();
  });

  test("requires at least one role", async ({ page }) => {
    const dialog = await openAddForm(page);
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(`${LAST}Χωρίς`);
    await dialog.getByLabel(/^ενοικιαστής$/i).uncheck();
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();
    await expect(dialog.getByText(/τουλάχιστον έναν ρόλο/i)).toBeVisible();
  });

  test("adds a leaseholder with no account and no email", async ({ page }) => {
    const dialog = await openAddForm(page);
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(LAST);
    await dialog.locator("input[name=fatherName]").fill("Ιωάννης");
    await dialog.locator("input[name=afm]").fill(AFM);
    await dialog.locator("input[name=birthDate]").fill("1950-01-31");
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();

    const row = personRow(page, LAST);
    await expect(row).toBeVisible({ timeout: 10000 });
    // Display name is "Επώνυμο Όνομα"
    await expect(row.getByText(`${LAST} ${FIRST}`)).toBeVisible();
    await expect(row.getByText(AFM)).toBeVisible();
    await expect(row.getByText(/χωρίς λογαριασμό/i)).toBeVisible();
    await expect(row.getByRole("button", { name: /αποστολή πρόσκλησης/i })).toBeVisible();

    // Still there after a reload (saved in the database)
    await page.reload();
    await expect(personRow(page, LAST)).toBeVisible({ timeout: 10000 });
  });

  test("rejects a duplicate ΑΦΜ", async ({ page }) => {
    const dialog = await openAddForm(page);
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(`${LAST}Β`);
    await dialog.locator("input[name=afm]").fill(AFM);
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();
    await expect(dialog.getByText(/ήδη καταχωρημένος/i)).toBeVisible({ timeout: 10000 });
  });

  test("edits a person's details", async ({ page }) => {
    await page.goto("/el/users");
    await personRow(page, LAST).getByRole("button", { name: /επεξεργασία/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator("input[name=fatherName]")).toHaveValue("Ιωάννης", { timeout: 10000 });
    await expect(dialog.locator("input[name=birthDate]")).toHaveValue("1950-01-31");
    await expect(dialog.getByLabel(/καμία αλλαγή/i)).toBeChecked();

    await dialog.locator("input[name=motherName]").fill("Μαρία");
    await dialog.locator("input[name=idCardNumber]").fill("ab 123456");
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();
    await expect(dialog).toBeHidden({ timeout: 10000 });

    await page.reload();
    await personRow(page, LAST).getByRole("button", { name: /επεξεργασία/i }).click();
    await expect(dialog.locator("input[name=motherName]")).toHaveValue("Μαρία", { timeout: 10000 });
    // ΑΔΤ is stored upper-cased
    await expect(dialog.locator("input[name=idCardNumber]")).toHaveValue("AB 123456");
  });

  test("invitation row action asks for an email (not sent)", async ({ page }) => {
    await page.goto("/el/users");
    await personRow(page, LAST).getByRole("button", { name: /αποστολή πρόσκλησης/i }).click();
    const dialog = page.getByRole("dialog");
    const email = dialog.locator("input[name=email]");
    await expect(email).toBeVisible({ timeout: 10000 });
    await expect(email).toHaveValue("");
    await expect(email).toHaveAttribute("required", "");
    await dialog.getByRole("button", { name: /ακύρωση/i }).click();
    await expect(dialog).toBeHidden();
  });

  test("a leaseholder without an account appears in the owner's leaseholder picker", async ({ browser }) => {
    const email = process.env.TEST_OWNER_EMAIL;
    const password = process.env.TEST_OWNER_PASSWORD;
    test.skip(!email || !password, "TEST_OWNER_EMAIL / TEST_OWNER_PASSWORD not set");

    const { context, page } = await loginAs(browser, email!, password!);
    await expect(page).toHaveURL(/\/el\/(fields|select-role)/, { timeout: 15000 });
    if (page.url().includes("select-role")) {
      await page.getByRole("button", { name: /ιδιοκτήτης|land owner/i }).click();
      await expect(page).toHaveURL(/\/el\/fields/, { timeout: 15000 });
    }
    await page.goto("/el/fields/new");
    const option = page.locator("select option", { hasText: LAST });
    await expect(option).toHaveCount(1, { timeout: 15000 });
    // ΑΦΜ is shown to tell namesakes apart
    await expect(option).toContainText(AFM);
    await context.close();
  });

  test("“set a password now” creates an active account that can log in", async ({ page, browser }) => {
    const dialog = await openAddForm(page);
    await dialog.locator("input[name=firstName]").fill(FIRST);
    await dialog.locator("input[name=lastName]").fill(LOGIN_LAST);
    await dialog.getByLabel(/ορισμός κωδικού τώρα/i).check();
    await dialog.locator("input[name=email]").fill(LOGIN_EMAIL);
    await dialog.locator("input[name=password]").fill(LOGIN_PASSWORD);
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();

    const row = personRow(page, LOGIN_LAST);
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row.getByText(/ενεργός/i)).toBeVisible();
    await expect(row.getByRole("button", { name: /πρόσκληση/i })).toHaveCount(0);

    const { context, page: lh } = await loginAs(browser, LOGIN_EMAIL, LOGIN_PASSWORD);
    await expect(lh).toHaveURL(/\/el\/my-fields/, { timeout: 15000 });
    await context.close();
  });

  test("an active account needs an email", async ({ page }) => {
    await page.goto("/el/users");
    await personRow(page, LOGIN_LAST).getByRole("button", { name: /επεξεργασία/i }).click();
    const dialog = page.getByRole("dialog");
    // No access choice for someone who can already log in, and email is required
    await expect(dialog.getByLabel(/χωρίς λογαριασμό/i)).toHaveCount(0);
    await expect(dialog.locator("input[name=email]")).toHaveAttribute("required", "");
    await dialog.getByRole("button", { name: /ακύρωση/i }).click();
  });

  test("admin cannot remove their own Super Admin role", async ({ page }) => {
    const adminEmail = process.env.TEST_ADMIN_EMAIL!;
    await page.goto("/el/users");
    await page.getByRole("row", { name: new RegExp(adminEmail.replace(/[.+]/g, "\\$&"), "i") })
      .getByRole("button", { name: /επεξεργασία/i })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/^διαχειριστής$/i).uncheck();
    await dialog.getByLabel(/^ιδιοκτήτης$/i).check(); // keep one role so the server check is what fails
    await dialog.getByRole("button", { name: /^αποθήκευση$/i }).click();
    await expect(dialog.getByText(/από τον εαυτό σας/i)).toBeVisible({ timeout: 10000 });
    await dialog.getByRole("button", { name: /ακύρωση/i }).click();
  });

  test("works at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/el/users");
    const card = page.getByTestId("user-card").filter({ hasText: LAST });
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card.getByText(/χωρίς λογαριασμό/i)).toBeVisible();

    await page.getByRole("button", { name: ADD_BUTTON }).click();
    const dialog = page.getByRole("dialog");
    const box = await dialog.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(390);
    await expect(dialog.locator("input[name=firstName]")).toBeVisible();
    await dialog.getByRole("button", { name: /ακύρωση/i }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: /ακύρωση/i })).toBeVisible();
  });
});

// e2e/03-employer-ats.spec.js
const { test, expect } = require("@playwright/test");
const { attachErrorGuards } = require("./helpers");

test.describe("Employer Login -> ATS Applications -> View & Update Status", () => {
  test("logs in as employer, views candidate application, and updates status to approved", async ({ page }) => {
    const guards = attachErrorGuards(page);

    // 1. Employer Login
    await page.goto("/employer/login");
    await expect(page.locator('form[action="/employer/login"]')).toBeVisible();
    await page.fill('#email', "hr@techcorp.test");
    await page.fill('#password', "EmployerPass123!");
    await Promise.all([
      page.waitForURL((url) => !url.pathname.endsWith("/employer/login")),
      page.click('form[action="/employer/login"] button[type="submit"]'),
    ]);

    // 2. Open ATS Applications page (filtered to pre-seeded application so spec runs 100% standalone)
    await page.goto("/employer/cvs?keyword=Tran+Thi+Seeded");
    await expect(page.locator("body")).toContainText("Tran Thi Seeded");
    await expect(page.locator("body")).toContainText("Lead DevOps Engineer");

    // 3. View CV detail page
    const viewLink = page.locator('a[href^="/employer/cvs/"]:not([href*="export.csv"]):not([download])').first();
    await expect(viewLink).toBeVisible();
    await viewLink.click();
    await expect(page).toHaveURL(/\/employer\/cvs\/[a-f0-9]{24}$/i);
    await expect(page.locator("body")).toContainText("Tran Thi Seeded");
    await expect(page.locator("body")).toContainText("Lead DevOps Engineer");

    // 4. Return to ATS list and approve application
    await page.goto("/employer/cvs?keyword=Tran+Thi+Seeded");
    const approveForm = page.locator('form[action$="/status"]').filter({ has: page.locator('input[value="approved"]') }).first();
    await expect(approveForm).toBeVisible();
    await Promise.all([
      page.waitForLoadState("networkidle"),
      approveForm.locator('button[type="submit"]').click(),
    ]);

    await expect(page.locator("body")).toContainText("Phù hợp");

    guards.assertClean();
  });
});

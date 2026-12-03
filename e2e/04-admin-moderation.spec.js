// e2e/04-admin-moderation.spec.js
const { test, expect } = require("@playwright/test");
const { attachErrorGuards } = require("./helpers");

test.describe("Admin Login -> Dashboard & Moderation Smoke Check", () => {
  test("logs in as admin, loads dashboard, and moderates employer job", async ({ page }) => {
    const guards = attachErrorGuards(page);

    // 1. Admin Login (2FA bypassed in NODE_ENV=test)
    await page.goto("/admin/login");
    await expect(page.locator('form[action="/admin/login"]')).toBeVisible();
    await page.fill("#email", "admin@vnitjobs.test");
    await page.fill("#password", "AdminPass123!");
    await Promise.all([
      page.waitForURL(/\/admin$/),
      page.click('form[action="/admin/login"] button[type="submit"]'),
    ]);

    // 2. Admin Dashboard smoke check
    await expect(page.locator("h1")).toContainText("Bảng điều khiển Hệ thống");
    await expect(page.locator("body")).toContainText("Tổng Ứng viên");
    await expect(page.locator("body")).toContainText("Tổng Nhà tuyển dụng");

    // 3. Employers list -> Employer detail -> Job moderation toggle
    await page.goto("/admin/employers");
    await expect(page.locator("body")).toContainText("TechCorp Vietnam");

    const employerDetailLink = page.locator('a[href^="/admin/employers/"]').filter({ hasText: /TechCorp|Xem/i }).first();
    await expect(employerDetailLink).toBeVisible();
    await employerDetailLink.click();
    await expect(page).toHaveURL(/\/admin\/employers\/[a-f0-9]{24}$/i);

    await expect(page.locator("body")).toContainText("Senior Node.js Backend Engineer");
    const modForm = page.locator('form[action^="/admin/jobs/"][action$="/moderation"]').first();
    await expect(modForm).toBeVisible();

    // Hide job then restore to visible
    await Promise.all([
      page.waitForLoadState("networkidle"),
      modForm.locator('button[type="submit"]').click(),
    ]);
    await expect(page.locator("body")).toContainText("Đã ẩn");

    await Promise.all([
      page.waitForLoadState("networkidle"),
      page.locator('form[action^="/admin/jobs/"][action$="/moderation"]').first().locator('button[type="submit"]').click(),
    ]);
    await expect(page.locator("body")).toContainText("Hiển thị");

    guards.assertClean();
  });
});

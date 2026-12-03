// e2e/01-public-browse.spec.js
/* global document, window */
const { test, expect } = require("@playwright/test");
const { attachErrorGuards } = require("./helpers");

test.describe("Public Homepage, Job Search & Job Detail", () => {
  test("renders homepage, searches for seeded job, and opens job detail without errors", async ({ page }) => {
    const guards = attachErrorGuards(page);

    // 1. Homepage
    const homeRes = await page.goto("/");
    expect(homeRes.status()).toBe(200);
    await expect(page).toHaveTitle(/VN\.ITJobs/i);
    await expect(page.locator("body")).toContainText("VN.ITJobs");

    // Verify no horizontal overflow on current viewport (Desktop or Mobile)
    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
    expect(hasHorizontalOverflow).toBe(false);

    // 2. Job Search
    const searchRes = await page.goto("/search?keyword=Node.js");
    expect(searchRes.status()).toBe(200);
    const jobLink = page.locator('a[href="/jobs/senior-nodejs-backend-engineer"]').first();
    await expect(jobLink).toBeVisible();
    await expect(page.locator("body")).toContainText("Senior Node.js Backend Engineer");
    await expect(page.locator("body")).toContainText("TechCorp Vietnam");

    // 3. Job Detail
    await jobLink.click();
    await expect(page).toHaveURL(/\/jobs\/senior-nodejs-backend-engineer$/);
    await expect(page.locator("h1")).toContainText("Senior Node.js Backend Engineer");
    await expect(page.locator("body")).toContainText("TechCorp Vietnam");

    guards.assertClean();
  });
});

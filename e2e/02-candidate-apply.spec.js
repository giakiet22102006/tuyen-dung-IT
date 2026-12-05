// e2e/02-candidate-apply.spec.js
const { test, expect } = require("@playwright/test");
const { attachErrorGuards, createSamplePdfBuffer } = require("./helpers");

test.describe("Candidate Login -> View Job -> Apply with PDF CV", () => {
  test("logs in via real form (CSRF + Cookie Auth), views job, and uploads PDF CV via Multer", async ({ page }) => {
    const guards = attachErrorGuards(page);

    // 1. Candidate Login
    await page.goto("/candidate/login");
    await expect(page.locator('form[action="/candidate/login"]')).toBeVisible();
    await page.fill('#email', "candidate@vnitjobs.test");
    await page.fill('#password', "CandidatePass123!");
    await Promise.all([
      page.waitForURL((url) => !url.pathname.endsWith("/candidate/login")),
      page.click('form[action="/candidate/login"] button[type="submit"]'),
    ]);

    // 2. Navigate to Job Detail
    await page.goto("/jobs/senior-nodejs-backend-engineer");
    await expect(page.locator("h1")).toContainText("Senior Node.js Backend Engineer");

    // 3. Open Quick Apply modal
    const openApplyBtn = page.locator(".btn-open-quick-apply").first();
    await expect(openApplyBtn).toBeVisible();
    await openApplyBtn.click();

    const applyForm = page.locator("#formQuickApply");
    await expect(applyForm).toBeVisible();

    // 4. Fill form & attach real generated PDF buffer
    await page.fill("#quickApplyFullName", "Nguyen Van Candidate");
    await page.fill("#quickApplyEmail", "candidate@vnitjobs.test");
    await page.fill("#quickApplyPhone", "0987654321");

    const pdfBuffer = await createSamplePdfBuffer();
    await page.setInputFiles("#quickApplyCvInput", {
      name: "candidate-cv.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuffer,
    });

    const [applyRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes("/jobs/senior-nodejs-backend-engineer/apply") &&
          res.request().method() === "POST"
      ),
      page.click("#btnSubmitQuickApply"),
    ]);
    expect(applyRes.status()).toBeLessThan(400);
    await expect(page.locator("body")).toContainText("Nộp hồ sơ ứng tuyển thành công");

    // 5. Verify application appears in /candidate/applied-jobs
    await page.goto("/candidate/applied-jobs");
    await expect(page.locator("body")).toContainText("Senior Node.js Backend Engineer");
    await expect(page.locator("body")).toContainText("TechCorp Vietnam");

    guards.assertClean();
  });
});

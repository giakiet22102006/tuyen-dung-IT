// tests/security_round3_fe_csp_sri.test.js
const fs = require("fs");
const path = require("path");
const pug = require("pug");
const express = require("express");
const request = require("supertest");

const { formatInlineMarkdown } = require("../public/assets/js/feedback-widget");
const { safeUrl } = require("../src/utils/securityHelpers");

const ROOT = path.join(__dirname, "..");
const readProjectFile = (relPath) => fs.readFileSync(path.join(ROOT, relPath), "utf8");

const CHART_JS_SRI = "sha384-bs/nf9FbdNouRbMiFcrcZfLXYPKiPaGVGplVbv7dLGECccEXDW+S3zjqSKR5ZEaD";
const FONT_AWESOME_SRI = "sha384-nRgPTkuX86pH8yjPJUAFuASXQSSl2/bBUiNV47vSYpKFxHJhbcrGnmlYpYJMeD7a";

describe("Round 3 Security Fixes: M6 — Chat Widget Markdown Attribute Breakout", () => {
  test("blocks HTML attribute breakout payloads inside markdown link URLs", () => {
    const breakoutPayloads = [
      "[x](https://evil.com/`onload=alert(1)`)",
      "[x](https://evil.com/*a*)",
      "[x](https://evil.com/**a**)",
      '[x](https://evil.com/"onclick=alert(1))',
      "[x](https://evil.com/'onclick=alert(1))",
      "[x](https://evil.com/<script>alert(1)</script>)",
      "[x](javascript:alert(1))",
      "[x](//evil.com/phish)",
    ];

    for (const payload of breakoutPayloads) {
      const html = formatInlineMarkdown(payload);
      expect(html).not.toMatch(/<a\s+href=/i);
      expect(html).not.toMatch(/href="[^"]*<(?:code|strong|em)/i);
    }
  });

  test("renders valid external/internal markdown links and inline formatting safely", () => {
    const external = formatInlineMarkdown("Xem [VN.ITJobs](https://tuyen-dung-it.vercel.app/jobs) ngay");
    expect(external).toContain(
      '<a href="https://tuyen-dung-it.vercel.app/jobs" target="_blank" rel="noopener noreferrer" class="text-[#0066CC] hover:underline font-[600]">VN.ITJobs</a>'
    );

    const internal = formatInlineMarkdown("Mở [Tìm việc](/search?keyword=nodejs&amp;city=hcm)");
    expect(internal).toContain(
      '<a href="/search?keyword=nodejs&amp;city=hcm" class="text-[#0066CC] hover:underline font-[600]">Tìm việc</a>'
    );
    expect(internal).not.toContain('target="_blank"');

    const formattedLabel = formatInlineMarkdown(
      "Dùng [**CV** với `NodeJS` và *Express*](/jobs) hoặc **nhấn** `Enter` *ngay*"
    );
    expect(formattedLabel).toContain('<a href="/jobs" class="text-[#0066CC] hover:underline font-[600]">');
    expect(formattedLabel).toContain('<strong class="font-[700] text-slate-900">CV</strong>');
    expect(formattedLabel).toContain(
      '<code class="px-[4px] py-[1px] rounded bg-slate-100 text-[#0055B3] font-mono text-[11.5px]">NodeJS</code>'
    );
    expect(formattedLabel).toContain("<em>Express</em>");
    expect(formattedLabel).toContain('<strong class="font-[700] text-slate-900">nhấn</strong>');
    expect(formattedLabel).toContain("<em>ngay</em>");
  });

  test("prevents placeholder collision when input contains NUL bytes or $ replacement tokens", () => {
    const withCollision = formatInlineMarkdown("\u0000LINK_0\u0000 [Link $&](/jobs/$&)");
    expect(withCollision).toContain('<a href="/jobs/$&"');
    expect(withCollision).toContain(">Link $&</a>");
    expect(withCollision).not.toContain("\u0000");
  });
});

describe("Round 3 Security Fixes: M7 — Verified SRI Hashes on All cdnjs Assets", () => {
  test("views/admin/dashboard.pug has verified Chart.js 4.4.1 SRI hash and crossorigin", () => {
    const src = readProjectFile("views/admin/dashboard.pug");
    const chartTag = src.match(/script\([^)]*cdnjs\.cloudflare\.com\/ajax\/libs\/Chart\.js\/4\.4\.1\/chart\.umd\.min\.js[^)]*\)/);
    expect(chartTag).not.toBeNull();
    expect(chartTag[0]).toContain(`integrity="${CHART_JS_SRI}"`);
    expect(chartTag[0]).toContain('crossorigin="anonymous"');
    expect(chartTag[0]).toContain('referrerpolicy="no-referrer"');
    expect(() =>
      pug.compileFile(path.join(ROOT, "views/admin/dashboard.pug"), { basedir: path.join(ROOT, "views") })
    ).not.toThrow();
  });

  test("views/layouts/default.pug has verified Font Awesome 6.7.2 SRI hash on all 3 link tags", () => {
    const src = readProjectFile("views/layouts/default.pug");
    const faTags = src.match(
      /link\([^)]*cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/6\.7\.2\/css\/all\.min\.css[^)]*\)/g
    );
    expect(faTags).not.toBeNull();
    expect(faTags).toHaveLength(3);
    for (const tag of faTags) {
      expect(tag).toContain(`integrity="${FONT_AWESOME_SRI}"`);
      expect(tag).toContain('crossorigin="anonymous"');
      expect(tag).toContain('referrerpolicy="no-referrer"');
    }
    expect(() =>
      pug.compileFile(path.join(ROOT, "views/layouts/default.pug"), { basedir: path.join(ROOT, "views") })
    ).not.toThrow();
  });

  test.each([
    "views/layouts/admin.pug",
    "views/admin/login.pug",
    "views/admin/verify-2fa.pug",
  ])("%s has verified Font Awesome 6.7.2 SRI hash and crossorigin", (templatePath) => {
    const src = readProjectFile(templatePath);
    const faTags = src.match(
      /link\([^)]*cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/6\.7\.2\/css\/all\.min\.css[^)]*\)/g
    );
    expect(faTags).not.toBeNull();
    expect(faTags.length).toBeGreaterThanOrEqual(1);
    for (const tag of faTags) {
      expect(tag).toContain(`integrity="${FONT_AWESOME_SRI}"`);
      expect(tag).toContain('crossorigin="anonymous"');
      expect(tag).toContain('referrerpolicy="no-referrer"');
    }
    expect(() =>
      pug.compileFile(path.join(ROOT, templatePath), { basedir: path.join(ROOT, "views") })
    ).not.toThrow();
  });
});

describe("Round 3 Security Fixes: L6 — Template Hygiene & Contact Email Validation", () => {
  test("views/admin/articles/index.pug guards sourceUrl with safeUrl and rejects javascript: URLs", () => {
    const src = readProjectFile("views/admin/articles/index.pug");
    expect(src).toContain("safeUrl(art.sourceUrl)");

    const html = pug.renderFile(path.join(ROOT, "views/admin/articles/index.pug"), {
      basedir: path.join(ROOT, "views"),
      adminPath: "admin-portal",
      csrfToken: "csrf-test",
      currentPath: "/admin-portal/articles",
      safeUrl,
      query: {},
      filters: {},
      categories: { TECH_NEWS: "tech-news" },
      categoryLabels: { "tech-news": "Tin công nghệ" },
      audiences: { ALL: "all" },
      audienceLabels: { all: "Tất cả" },
      stats: { total: 2, published: 2, draft: 0, original: 0, curated: 2 },
      pagination: { page: 1, totalPages: 1, total: 2 },
      articles: [
        {
          _id: "art1",
          title: "Evil Article",
          slug: "evil-article",
          category: "tech-news",
          targetAudience: "all",
          isOriginal: false,
          sourceName: "XSS Source",
          sourceUrl: "javascript:alert(1)",
          views: 10,
          isPublished: true,
        },
        {
          _id: "art2",
          title: "Safe Article",
          slug: "safe-article",
          category: "tech-news",
          targetAudience: "all",
          isOriginal: false,
          sourceName: "Trusted Source",
          sourceUrl: "https://example.com/post/1",
          views: 25,
          isPublished: true,
        },
      ],
    });

    expect(html).not.toContain("javascript:alert(1)");
    expect(html).toContain('href="https://example.com/post/1"');
  });

  test("views/pages/salary-benchmark.pug encodes query.position and query.city with encodeURIComponent", () => {
    const src = readProjectFile("views/pages/salary-benchmark.pug");
    expect(src).toContain("encodeURIComponent(query.position || 'junior')");
    expect(src).toContain("encodeURIComponent(query.city || '')");

    const html = pug.renderFile(path.join(ROOT, "views/pages/salary-benchmark.pug"), {
      basedir: path.join(ROOT, "views"),
      csrfToken: "csrf-test",
      cspNonce: "nonce-test",
      currentUrl: "/salary",
      siteSettings: {},
      user: null,
      role: null,
      flash: {},
      safeUrl,
      query: {
        position: 'junior&injected=1"',
        city: "ha-noi&extra=true",
        skill: "nodejs",
        salary: "",
      },
      stats: {
        position: "Junior",
        skill: "NodeJS",
        city: "Hà Nội",
        salaryMin: 12000000,
        salaryAvg: 18000000,
        salaryMax: 25000000,
        sampleSize: 42,
        percentile: null,
      },
      relatedJobs: [],
      labels: {
        getCityLabel: (c) => c,
        getPositionLabel: (p) => p,
        getWorkingFormLabel: (w) => w,
      },
      formatDate: () => "01/01/2026",
    });

    expect(html).toContain(
      "/salary?position=junior%26injected%3D1%22&amp;skill=golang&amp;city=ha-noi%26extra%3Dtrue"
    );
  });

  test("POST /api/feedback rejects malformed contactEmail with 400 and accepts valid or empty email", async () => {
    await jest.isolateModulesAsync(async () => {
      const mockSave = jest.fn().mockResolvedValue(undefined);
      const MockFeedback = jest.fn().mockImplementation((doc) => ({
        ...doc,
        save: mockSave,
      }));

      jest.doMock("../src/models", () => ({
        Feedback: MockFeedback,
      }));

      const { postSubmitFeedback } = require("../src/controllers/client/clientStatic.controller");

      const app = express();
      app.use(express.json());
      app.post("/api/feedback", postSubmitFeedback);

      const invalidEmails = [
        "not-an-email",
        "missing-domain@",
        "@missing-local.com",
        "user@domain",
        "user@domain.c",
        "user name@example.com",
      ];

      for (const badEmail of invalidEmails) {
        const res = await request(app).post("/api/feedback").send({
          type: "bug",
          title: "Test bug",
          content: "Valid feedback content",
          contactEmail: badEmail,
        });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toBe("Email liên hệ không hợp lệ.");
      }
      expect(mockSave).not.toHaveBeenCalled();

      const validRes = await request(app).post("/api/feedback").send({
        type: "bug",
        title: "Test bug",
        content: "Valid feedback content",
        contactEmail: "developer@vnitjobs.vn",
      });
      expect(validRes.status).toBe(200);
      expect(validRes.body.success).toBe(true);
      expect(mockSave).toHaveBeenCalledTimes(1);

      const emptyEmailRes = await request(app).post("/api/feedback").send({
        type: "feature",
        content: "Feedback without email",
        contactEmail: "   ",
      });
      expect(emptyEmailRes.status).toBe(200);
      expect(emptyEmailRes.body.success).toBe(true);
      expect(mockSave).toHaveBeenCalledTimes(2);
    });
  });
});

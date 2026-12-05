// tests/security_round2_ai_redos.test.js
const express = require("express");
const request = require("supertest");

describe("Round 2 Security Remediation: AI ReDoS, CSRF Ordering, Query Bounds & Tool Clamping", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  describe("1. H2 - Linear-Time HTML Parsing (htmlparser2) & ReDoS Stress Tests", () => {
    test("parseHtmlArticle handles 200KB adversarial unclosed <script>/<article>/<img src=...> in < 200ms", () => {
      const { parseHtmlArticle } = require("../src/services/ai/aiContent");

      const payloads = [
        "<script>".repeat(25000), // 200 KB of unclosed <script>
        "<article>".repeat(22500), // >200 KB of unclosed <article>
        '<div class="post-content">'.repeat(8000), // >200 KB of unclosed content divs
        '<img src="https://cdn.example.com/uploads/pic.jpg" '.repeat(4500), // >200 KB of unclosed img tags
        `<header>${"<nav>".repeat(10000)}text${"</nav>".repeat(10000)}</header>`,
      ];

      for (const payload of payloads) {
        expect(payload.length).toBeGreaterThan(100000);
        const start = performance.now();
        const result = parseHtmlArticle(payload, "https://example.com/blog/test");
        const elapsedMs = performance.now() - start;

        expect(elapsedMs).toBeLessThan(200);
        expect(result).toHaveProperty("fetchedText");
        expect(Array.isArray(result.images)).toBe(true);
        expect(result.images.length).toBeLessThanOrEqual(20);
      }
    });

    test("extractImagesFromRawContent handles 200KB adversarial Markdown & HTML <img> in < 200ms", () => {
      const { extractImagesFromRawContent } = require("../src/services/ai/aiContent");

      const badMd = "![".repeat(100000) + "(https://example.com/a.jpg)";
      const badImg = "<img src=".repeat(25000);

      const t0 = performance.now();
      const res1 = extractImagesFromRawContent(badMd, []);
      expect(performance.now() - t0).toBeLessThan(200);
      expect(Array.isArray(res1)).toBe(true);

      const t1 = performance.now();
      const res2 = extractImagesFromRawContent(badImg, []);
      expect(performance.now() - t1).toBeLessThan(200);
      expect(Array.isArray(res2)).toBe(true);
    });

    test("parseHtmlArticle extracts metadata, skips boilerplate subtrees, prefers <article>, resolves relative images and caps at 20", () => {
      const { parseHtmlArticle } = require("../src/services/ai/aiContent");

      const manyImages = Array.from({ length: 25 }, (_, i) => {
        return `<img src="/uploads/img-${i}.jpg" alt="Image ${i}" />`;
      }).join("\n");

      const html = `
        <!doctype html>
        <html>
          <head>
            <title>Deep Dive Node.js | TechBlog</title>
            <meta property="og:image" content="https://cdn.example.com/uploads/og.jpg" />
            <meta name="author" content="Nguyen Van A" />
          </head>
          <body>
            <header>
              <nav>MENU_NOISE_SHOULD_BE_SKIPPED</nav>
              <img src="https://cdn.example.com/uploads/header-noise.jpg" alt="Noise" />
            </header>
            <script>const SECRET_SCRIPT_NOISE = 1;</script>
            <style>.hidden { display: none; }</style>
            <aside>SIDEBAR_NOISE</aside>
            <article>
              <h1>Node.js Event Loop</h1>
              <p>Main article body content here.</p>
              <img src="/uploads/placeholder.jpg" data-src="/uploads/lazy-hero.webp" alt="Hero" />
              <img src="/uploads/company-logo.png" alt="Logo excluded" />
              <img src="/uploads/user-avatar.jpg" alt="Avatar excluded" />
              <img src="data:image/png;base64,AAAA" alt="Data URI excluded" />
              ${manyImages}
            </article>
            <footer>FOOTER_NOISE</footer>
          </body>
        </html>
      `;

      const parsed = parseHtmlArticle(html, "https://example.com/blog/nodejs");

      expect(parsed.thumbnail).toBe("https://cdn.example.com/uploads/og.jpg");
      expect(parsed.originalAuthor).toBe("Nguyen Van A");
      expect(parsed.pageTitle).toBe("Deep Dive Node.js");
      expect(parsed.fetchedText).toContain("Node.js Event Loop");
      expect(parsed.fetchedText).toContain("Main article body content here.");
      expect(parsed.fetchedText).not.toContain("MENU_NOISE_SHOULD_BE_SKIPPED");
      expect(parsed.fetchedText).not.toContain("SECRET_SCRIPT_NOISE");
      expect(parsed.fetchedText).not.toContain("SIDEBAR_NOISE");
      expect(parsed.fetchedText).not.toContain("FOOTER_NOISE");

      expect(parsed.images.length).toBe(20);
      expect(parsed.images[0]).toEqual({
        src: "https://example.com/uploads/lazy-hero.webp",
        alt: "Hero",
      });
      expect(parsed.images.some((i) => i.src.includes("logo") || i.src.includes("avatar"))).toBe(false);
      expect(parsed.images.some((i) => i.src.includes("header-noise"))).toBe(false);
    });

    test("curateArticleFromSourceWithAi defensively caps rawContent (50k) and sourceUrl (2048)", async () => {
      const mockCallGemini = jest.fn().mockResolvedValue(
        JSON.stringify({
          title: "Bài viết đã biên tập",
          slug: "bai-viet-da-bien-tap",
          category: "tech_trends",
          summary: "Tóm tắt",
          content: "<h2>Tổng quan</h2><p>Nội dung</p>",
          tags: ["IT"],
          readingTime: 5,
        })
      );

      jest.doMock("../src/services/ai/safeFetch", () => ({
        MAX_RESPONSE_BYTES: 2 * 1024 * 1024,
        resolveAndVerifySafeExternalUrl: jest.fn().mockResolvedValue(false),
        safeExternalFetch: jest.fn(),
      }));
      jest.doMock("../src/services/ai/aiClient", () => ({
        callGemini: mockCallGemini,
        parseJsonFromLlm: (raw) => JSON.parse(raw),
      }));

      const { curateArticleFromSourceWithAi } = require("../src/services/ai/aiContent");
      const hugeUrl = "https://example.com/" + "a".repeat(5000);
      const hugeContent = "Hello IT world. ".repeat(5000); // ~80,000 chars

      const result = await curateArticleFromSourceWithAi({
        sourceUrl: hugeUrl,
        rawContent: hugeContent,
      });

      expect(result.sourceUrl.length).toBeLessThanOrEqual(2048);
      expect(mockCallGemini).toHaveBeenCalledTimes(1);
    });
  });

  describe("2. H2 & L13 - adminArticle.controller.js Input Bounds & Production Error Scrubbing", () => {
    test("postAiCurate rejects non-string inputs, sourceUrl > 2048, and rawContent > 50000 with HTTP 400", async () => {
      const { postAiCurate } = require("../src/controllers/admin/adminArticle.controller");

      const makeRes = () => {
        const res = {
          statusCode: 200,
          body: null,
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(payload) {
            this.body = payload;
            return this;
          },
        };
        return res;
      };

      // Non-string types
      const resType = makeRes();
      await postAiCurate({ body: { sourceUrl: { $ne: "" }, rawContent: "" } }, resType);
      expect(resType.statusCode).toBe(400);
      expect(resType.body.success).toBe(false);

      // sourceUrl > 2048
      const resUrl = makeRes();
      await postAiCurate({ body: { sourceUrl: "https://example.com/" + "x".repeat(2050), rawContent: "" } }, resUrl);
      expect(resUrl.statusCode).toBe(400);
      expect(resUrl.body.success).toBe(false);

      // rawContent > 50000
      const resContent = makeRes();
      await postAiCurate({ body: { sourceUrl: "", rawContent: "A".repeat(50001) } }, resContent);
      expect(resContent.statusCode).toBe(400);
      expect(resContent.body.success).toBe(false);
    });

    test("postCreate and postEdit scrub raw uploadErr.message in production and log via logger", async () => {
      const mockLoggerError = jest.fn();
      jest.doMock("../src/config/env", () => ({ NODE_ENV: "production" }));
      jest.doMock("../src/utils/logger", () => ({
        error: mockLoggerError,
        warn: jest.fn(),
        info: jest.fn(),
        debug: jest.fn(),
      }));
      jest.doMock("../src/services/storage.service", () => ({
        uploadArticleThumbnail: jest.fn().mockRejectedValue(new Error("S3_INTERNAL_BUCKET_SECRET_LEAK")),
      }));

      const { postCreate, postEdit } = require("../src/controllers/admin/adminArticle.controller");

      const flashCallsCreate = [];
      const reqCreate = {
        body: { title: "Title", summary: "Summary", content: "<p>Body</p>" },
        file: { originalname: "thumb.png", buffer: Buffer.from("fake") },
        flash: (type, msg) => flashCallsCreate.push({ type, msg }),
      };
      const resCreate = {
        locals: { adminPath: "admin" },
        redirect: jest.fn(),
      };

      await postCreate(reqCreate, resCreate);
      expect(mockLoggerError).toHaveBeenCalledTimes(1);
      expect(flashCallsCreate[0].msg).not.toContain("S3_INTERNAL_BUCKET_SECRET_LEAK");
      expect(resCreate.redirect).toHaveBeenCalledWith("/admin/articles/create");

      const flashCallsEdit = [];
      const reqEdit = {
        params: { id: "507f1f77bcf86cd799439011" },
        body: { title: "Title", summary: "Summary", content: "<p>Body</p>" },
        file: { originalname: "thumb.png", buffer: Buffer.from("fake") },
        flash: (type, msg) => flashCallsEdit.push({ type, msg }),
      };
      const resEdit = {
        locals: { adminPath: "admin" },
        redirect: jest.fn(),
      };

      await postEdit(reqEdit, resEdit);
      expect(mockLoggerError).toHaveBeenCalledTimes(2);
      expect(flashCallsEdit[0].msg).not.toContain("S3_INTERNAL_BUCKET_SECRET_LEAK");
      expect(resEdit.redirect).toHaveBeenCalledWith("/admin/articles/507f1f77bcf86cd799439011/edit");
    });
  });

  describe("3. M8 - /api/ai/match-cv CSRF Ordering Before File Upload", () => {
    test("rejects missing CSRF token BEFORE uploadCvMiddleware executes", async () => {
      const uploadSpy = jest.fn((_req, _res, next) => next());
      const csrfRejectSpy = jest.fn((_req, res) => {
        return res.status(403).json({ success: false, message: "Invalid CSRF token" });
      });

      jest.doMock("../src/middlewares/upload.middleware", () => ({
        uploadCvMiddleware: uploadSpy,
      }));
      jest.doMock("../src/middlewares/csrf.middleware", () => ({
        doubleCsrfProtection: csrfRejectSpy,
      }));
      jest.doMock("../src/middlewares/rateLimit.middleware", () => ({
        aiRateLimiter: (_req, _res, next) => next(),
      }));
      jest.doMock("../src/controllers/ai/ai.controller", () => ({
        postMatchCv: jest.fn((_req, res) => res.json({ ok: true })),
        postInterviewPrep: jest.fn((_req, res) => res.json({ ok: true })),
        postGenerateJobDescription: jest.fn((_req, res) => res.json({ ok: true })),
        postScreenCv: jest.fn((_req, res) => res.json({ ok: true })),
        postModerateJob: jest.fn((_req, res) => res.json({ ok: true })),
        getMarketInsights: jest.fn((_req, res) => res.json({ ok: true })),
      }));

      const aiRoute = require("../src/routes/ai.route");
      const app = express();
      app.use("/api/ai", aiRoute);

      const res = await request(app)
        .post("/api/ai/match-cv")
        .attach("cvFile", Buffer.from("%PDF-1.4 fake cv"), "cv.pdf");

      expect(res.status).toBe(403);
      expect(csrfRejectSpy).toHaveBeenCalledTimes(1);
      expect(uploadSpy).not.toHaveBeenCalled();
    });
  });

  describe("4. M8 - aiChatSchema pageContext.query Bounds", () => {
    test("accepts allowlisted query keys, strips unknown keys, and rejects oversized maps/keys/values", () => {
      const { aiChatSchema } = require("../src/validators/ai.validator");

      // Valid allowlisted + unknown key -> unknown key stripped
      const valid = aiChatSchema.safeParse({
        message: "Tìm việc ReactJS",
        pageContext: {
          pathname: "/search",
          query: {
            keyword: "reactjs",
            city: "ha-noi",
            utm_source: "should-be-stripped",
          },
        },
      });
      expect(valid.success).toBe(true);
      expect(valid.data.pageContext.query).toEqual({
        keyword: "reactjs",
        city: "ha-noi",
      });

      // > 10 entries rejected
      const tooMany = {};
      for (let i = 0; i < 11; i++) tooMany[`k${i}`] = "v";
      expect(
        aiChatSchema.safeParse({
          message: "Hello",
          pageContext: { query: tooMany },
        }).success
      ).toBe(false);

      // Key > 40 chars rejected
      expect(
        aiChatSchema.safeParse({
          message: "Hello",
          pageContext: { query: { ["a".repeat(41)]: "val" } },
        }).success
      ).toBe(false);

      // Value > 100 chars rejected
      expect(
        aiChatSchema.safeParse({
          message: "Hello",
          pageContext: { query: { keyword: "x".repeat(101) } },
        }).success
      ).toBe(false);
    });
  });

  describe("5. M11 - aiTools.service.js Argument Length & Limit Clamping", () => {
    test("clamps oversized string arguments, ignores non-string objects, and clamps limit to 1..20", async () => {
      const mockSearchJobs = jest.fn().mockResolvedValue({
        jobs: [],
        pagination: { totalItems: 0 },
      });
      const mockGetTopEmployers = jest.fn().mockResolvedValue([]);
      const mockGetCompanyDetails = jest.fn().mockResolvedValue(null);
      const mockFindOne = jest.fn().mockReturnValue({
        select: () => ({ lean: async () => null }),
      });

      jest.doMock("../src/services/job.service", () => ({
        getTotalPublicJobsCount: jest.fn().mockResolvedValue(0),
        getTopEmployers: mockGetTopEmployers,
        searchJobs: mockSearchJobs,
        getCompanyDetails: mockGetCompanyDetails,
        getJobDetails: jest.fn().mockResolvedValue(null),
      }));
      jest.doMock("../src/models", () => ({
        Employer: { findOne: mockFindOne },
      }));

      const { executeTool } = require("../src/services/aiTools.service");

      await executeTool("search_jobs", {
        keyword: "k".repeat(500),
        city: "c".repeat(300),
        skill: { $ne: "" }, // NoSQL operator object must become ""
        position: "p".repeat(300),
        workingForm: "w".repeat(300),
        benefit: "b".repeat(300),
        limit: 9999,
      });

      expect(mockSearchJobs).toHaveBeenCalledTimes(1);
      const calledParams = mockSearchJobs.mock.calls[0][0];
      expect(calledParams.keyword.length).toBe(200);
      expect(calledParams.city.length).toBe(120);
      expect(calledParams.skill).toBe("");
      expect(calledParams.position.length).toBe(120);
      expect(calledParams.workingForm.length).toBe(120);
      expect(calledParams.benefit.length).toBe(120);

      // list_companies clamps limit to 20 max and 9 default on invalid/negative
      await executeTool("list_companies", { limit: 500 });
      expect(mockGetTopEmployers).toHaveBeenLastCalledWith(20);

      await executeTool("list_companies", { limit: -5 });
      expect(mockGetTopEmployers).toHaveBeenLastCalledWith(9);

      // get_company_details clamps slug to 200 and companyName to 120
      await executeTool("get_company_details", { slug: "s".repeat(400) });
      expect(mockGetCompanyDetails).toHaveBeenCalledWith("s".repeat(200));

      await executeTool("get_company_details", { companyName: "n".repeat(400) });
      const findArgs = mockFindOne.mock.calls[0][0];
      expect(findArgs.slug.length).toBe(120);
    });
  });
});

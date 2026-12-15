// tests/wave1_infra_security.test.js
const fs = require("fs");
const path = require("path");
const express = require("express");
const request = require("supertest");

const env = require("../src/config/env");
const { UPLOAD_LIMITS, USD_TO_VND_RATE, JOB_MODERATION } = require("../src/config/constants");
const { isJobPubliclyAvailable } = require("../src/services/job.service");
const { resolveCompanyLogoUrl, resolveJobImages } = require("../src/utils/mediaHelpers");
const authMiddleware = require("../src/middlewares/auth.middleware");
const { createRateLimiters } = require("../src/middlewares/rateLimit.middleware");
const mcpController = require("../src/controllers/mcp.controller");
const sentryUtil = require("../src/utils/sentry");
const aiRouter = require("../src/routes/ai.route");
const employerRouter = require("../src/routes/employer.route");
const candidateRouter = require("../src/routes/candidate.route");
const { getAllRegisteredModels } = require("../src/scripts/verify-indexes");
const {
  inferPositionFromTitle,
  sanitizeSeededJobDescription,
} = require("../src/constants/seed-templates");

describe("Wave 1+2 Infra, Security, Storage, Middleware & Docs Regressions", () => {
  const originalFetch = global.fetch;
  const originalStorageEnv = {
    STORAGE_DRIVER: env.STORAGE_DRIVER,
    CLOUDINARY_CLOUD_NAME: env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: env.CLOUDINARY_API_SECRET,
  };

  afterEach(() => {
    global.fetch = originalFetch;
    Object.assign(env, originalStorageEnv);
    jest.restoreAllMocks();
  });

  // 1. RBAC: recruiter blocked 403 on POST /api/ai/generate-jd + dead route/export cleanup
  describe("RBAC & Route Hardening", () => {
    test("POST /api/ai/generate-jd blocks employer recruiter with 403 via requireEmployerAdmin", async () => {
      const miniApp = express();
      miniApp.use(express.json());
      // Inject authenticated recruiter session before mounting aiRouter
      miniApp.use((req, _res, next) => {
        req.role = "employer";
        req.user = {
          _id: "507f1f77bcf86cd799439011",
          status: "active",
          companyName: "Test Corp",
          currentMember: { _id: "507f1f77bcf86cd799439012", role: "recruiter" },
        };
        next();
      });
      miniApp.use("/api/ai", aiRouter);

      const res = await request(miniApp)
        .post("/api/ai/generate-jd")
        .set("Accept", "application/json")
        .send({ title: "Senior NodeJS" });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain("Quản trị viên công ty");
    });

    test("POST /api/ai/generate-jd mounts requireEmployerAdmin in its middleware stack", () => {
      const layer = aiRouter.stack.find(
        (l) => l.route && l.route.path === "/generate-jd" && l.route.methods.post
      );
      expect(layer).toBeDefined();
      const hasAdminGuard = layer.route.stack.some(
        (s) => s.handle === authMiddleware.requireEmployerAdmin
      );
      expect(hasAdminGuard).toBe(true);
    });

    test("dead legacy POST /cvs/:id/invite route is removed and requireEmployerOwner export is removed", () => {
      const legacyInviteLayer = employerRouter.stack.find(
        (l) => l.route && l.route.path === "/cvs/:id/invite" && l.route.methods.post
      );
      expect(legacyInviteLayer).toBeUndefined();
      expect(authMiddleware.requireEmployerOwner).toBeUndefined();
    });
  });

  // 2. Rate limit: changePasswordRateLimiter redirects to /candidate/change-password & /employer/change-password
  describe("changePasswordRateLimiter", () => {
    test("redirects candidate and employer to their own change-password page with Vietnamese flash", async () => {
      const { changePasswordRateLimiter } = createRateLimiters({
        enforceLimits: true,
        maxOverrides: { changePassword: 1 },
      });

      const miniApp = express();
      const flashCalls = [];
      miniApp.use((req, _res, next) => {
        req.user = { _id: "user-1" };
        req.flash = (type, msg) => flashCalls.push({ type, msg });
        next();
      });
      miniApp.post("/candidate/change-password", changePasswordRateLimiter, (_req, res) =>
        res.status(200).send("ok")
      );
      miniApp.post("/employer/change-password", changePasswordRateLimiter, (_req, res) =>
        res.status(200).send("ok")
      );

      // 1st request allowed
      const first = await request(miniApp).post("/candidate/change-password");
      expect(first.status).toBe(200);

      // 2nd request on candidate -> redirects to /candidate/change-password (NOT /candidate/login)
      const candBlocked = await request(miniApp).post("/candidate/change-password");
      expect(candBlocked.status).toBe(302);
      expect(candBlocked.headers.location).toBe("/candidate/change-password");

      // 3rd request on employer -> redirects to /employer/change-password (NOT /employer/login)
      const empBlocked = await request(miniApp).post("/employer/change-password");
      expect(empBlocked.status).toBe(302);
      expect(empBlocked.headers.location).toBe("/employer/change-password");

      expect(flashCalls.some((f) => f.msg.includes("đổi mật khẩu quá nhiều lần"))).toBe(true);
    });

    test("candidate and employer /change-password POST routes no longer use loginRateLimiter", () => {
      const { loginRateLimiter, changePasswordRateLimiter } = require("../src/middlewares/rateLimit.middleware");

      for (const router of [candidateRouter, employerRouter]) {
        const layer = router.stack.find(
          (l) => l.route && l.route.path === "/change-password" && l.route.methods.post
        );
        expect(layer).toBeDefined();
        const handles = layer.route.stack.map((s) => s.handle);
        expect(handles).toContain(changePasswordRateLimiter);
        expect(handles).not.toContain(loginRateLimiter);
      }
    });
  });

  // 3. Locals Middleware: lazy POST validation re-render & /ics skip
  describe("locals.middleware POST lazy render & /ics optimization", () => {
    test("POST validation re-render lazily loads menuData & siteSetting while POST redirect & GET /ics skip DB queries", async () => {
      await jest.isolateModulesAsync(async () => {
        const getMenuDataMock = jest.fn().mockResolvedValue({
          skills: [{ name: "NodeJS", slug: "nodejs" }],
          topEmployers: [{ companyName: "Acme", slug: "acme" }],
          cities: [{ value: "ha-noi", label: "Hà Nội" }],
        });
        const getSettingsMock = jest.fn().mockResolvedValue({
          about: { heroTitle: "VN.ITJobs Settings" },
        });
        const getUnreadCountMock = jest.fn().mockResolvedValue(3);

        jest.doMock("../src/middlewares/csrf.middleware", () => ({
          generateToken: jest.fn().mockReturnValue("mock-csrf-token"),
        }));
        jest.doMock("../src/services/menu.service", () => ({
          getMenuData: getMenuDataMock,
        }));
        jest.doMock("../src/services/notification.service", () => ({
          getUnreadCount: getUnreadCountMock,
        }));
        jest.doMock("../src/models", () => ({
          SavedJob: { find: jest.fn() },
          Setting: { getSettings: getSettingsMock },
        }));

        const localsMiddleware = require("../src/middlewares/locals.middleware");
        const miniApp = express();
        miniApp.use(localsMiddleware);

        miniApp.post("/form-redirect", (_req, res) => res.redirect("/ok"));
        miniApp.get("/employer/cvs/123/ics", (_req, res) =>
          res.json({ menuSkills: res.locals.menuData.skills.length })
        );
        miniApp.post("/form-rerender", (_req, res) => {
          // Intercept final render to return loaded res.locals
          res.render("dummy", {}, () => {});
        });

        // 1. POST redirect -> 0 calls to menu/settings
        const redirectRes = await request(miniApp).post("/form-redirect");
        expect(redirectRes.status).toBe(302);
        expect(getMenuDataMock).not.toHaveBeenCalled();
        expect(getSettingsMock).not.toHaveBeenCalled();

        // 2. GET /ics -> 0 calls to menu/settings
        const icsRes = await request(miniApp).get("/employer/cvs/123/ics");
        expect(icsRes.status).toBe(200);
        expect(icsRes.body.menuSkills).toBe(0);
        expect(getMenuDataMock).not.toHaveBeenCalled();
        expect(getSettingsMock).not.toHaveBeenCalled();

        // 3. POST calling res.render -> lazily loads menuData & siteSetting before invoking original render
        const renderedLocals = await new Promise((resolve) => {
          const mockReq = { method: "POST", path: "/candidate/login", user: null, role: null, admin: null };
          const mockRes = {
            locals: {},
            render(view) {
              resolve({ view, locals: { ...this.locals } });
            },
          };
          localsMiddleware(mockReq, mockRes, () => {
            expect(mockRes.locals.uploadLimits).toEqual(UPLOAD_LIMITS);
            expect(typeof mockRes.locals.resolveCompanyLogoUrl).toBe("function");
            expect(typeof mockRes.locals.resolveJobImages).toBe("function");
            mockRes.render("pages/login");
          });
        });

        expect(renderedLocals.view).toBe("pages/login");
        expect(renderedLocals.locals.menuData.skills).toHaveLength(1);
        expect(renderedLocals.locals.siteSetting.heroTitle).toBe("VN.ITJobs Settings");
        expect(getMenuDataMock).toHaveBeenCalledTimes(1);
        expect(getSettingsMock).toHaveBeenCalledTimes(1);
      });
    });
  });

  // 4. UPLOAD_LIMITS 4MB sync across backend, Pug, and client JS
  describe("UPLOAD_LIMITS Single Source of Truth", () => {
    test("exports UPLOAD_LIMITS with CV_MAX_MB = 4 and USD_TO_VND_RATE = 25500", () => {
      expect(UPLOAD_LIMITS).toEqual({
        CV_MAX_MB: 4,
        AVATAR_MAX_MB: 2,
        LOGO_MAX_MB: 2,
        JOB_IMAGE_MAX_MB: 1,
        JOB_IMAGE_MAX_COUNT: 4,
        ARTICLE_THUMB_MAX_MB: 4,
      });
      expect(USD_TO_VND_RATE).toBe(25500);
    });

    test("default.pug exposes data-cv-max-mb and client JS reads cvMaxMb without hardcoded 5MB", () => {
      const defaultPug = fs.readFileSync(path.join(__dirname, "../views/layouts/default.pug"), "utf8");
      const domHelpersJs = fs.readFileSync(path.join(__dirname, "../public/assets/js/dom-helpers.js"), "utf8");
      const aiJs = fs.readFileSync(path.join(__dirname, "../public/assets/js/ai-features.js"), "utf8");
      const modalsJs = fs.readFileSync(path.join(__dirname, "../public/assets/js/job-modals.js"), "utf8");
      const uiActionsJs = fs.readFileSync(path.join(__dirname, "../public/assets/js/ui-actions.js"), "utf8");

      expect(defaultPug).toContain("data-cv-max-mb");
      expect(domHelpersJs).toContain("cvMaxMb");
      expect(aiJs).toContain("itjBindPdfDropzone");
      expect(aiJs).not.toContain("5 * 1024 * 1024");
      expect(aiJs).not.toContain("fa-sparkles");
      expect(modalsJs).toContain("itjBindPdfDropzone");
      expect(modalsJs).not.toContain("5 * 1024 * 1024");
      expect(uiActionsJs).toContain("data-submitter-mirror");
      expect(uiActionsJs).toContain("modalEl.hasAttribute(\"data-modal-flex\")");
    });
  });

  // 5. Storage / Cloudinary Option A: upload, restore, and delete cleanup parity
  describe("Cloudinary Cleanup Parity & Private CV Storage (Option A)", () => {
    test("deleteFile & deleteCV invoke Cloudinary signed destroy API when Cloudinary is active", async () => {
      env.STORAGE_DRIVER = "cloudinary";
      env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
      env.CLOUDINARY_API_KEY = "demo-key";
      env.CLOUDINARY_API_SECRET = "demo-secret";

      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ result: "ok" }),
      });
      global.fetch = fetchMock;

      const fileStore = require("../src/services/storage/fileStore");
      await fileStore.deleteFile("logo-abc123.webp", "logos");
      await fileStore.deleteCV("cv-abc123.pdf");

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/destroy");
      expect(fetchMock.mock.calls[0][1].body.toString()).toContain("public_id=vnitjobs%2Flogos%2Flogo-abc123");

      expect(fetchMock.mock.calls[1][0]).toBe("https://api.cloudinary.com/v1_1/demo-cloud/raw/destroy");
      expect(fetchMock.mock.calls[1][1].body.toString()).toContain("public_id=vnitjobs%2Fcv%2Fcv-abc123.pdf");
      expect(fetchMock.mock.calls[1][1].body.toString()).toContain("type=authenticated");
    });

    test("saveCvBuffer uploads to Cloudinary raw authenticated and ensureCVBuffer restores on cache miss", async () => {
      env.STORAGE_DRIVER = "cloudinary";
      env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
      env.CLOUDINARY_API_KEY = "demo-key";
      env.CLOUDINARY_API_SECRET = "demo-secret";

      const samplePdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
      const fetchMock = jest
        .fn()
        // 1st call: raw/upload
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ secure_url: "https://res.cloudinary.com/demo-cloud/raw/authenticated/vnitjobs/cv/test.pdf" }),
        })
        // 2nd call: raw/download on cache miss
        .mockResolvedValueOnce({
          ok: true,
          arrayBuffer: async () => samplePdf.buffer.slice(samplePdf.byteOffset, samplePdf.byteOffset + samplePdf.byteLength),
        })
        // 3rd call: raw/destroy during cleanup
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ result: "ok" }),
        });
      global.fetch = fetchMock;

      const storageService = require("../src/services/storage.service");
      const saved = await storageService.saveCvBuffer(samplePdf, "My_CV.pdf");
      expect(saved.key).toMatch(/^cv-[a-f0-9]+\.pdf$/);
      expect(fetchMock.mock.calls[0][0]).toBe("https://api.cloudinary.com/v1_1/demo-cloud/raw/upload");

      // Remove local cache file to simulate serverless /tmp cold-start miss
      const cachedPath = storageService.getCVPath(saved.key);
      if (cachedPath && fs.existsSync(cachedPath)) {
        fs.unlinkSync(cachedPath);
      }

      const restored = await storageService.ensureCVBuffer(saved.key);
      expect(Buffer.isBuffer(restored)).toBe(true);
      expect(restored.toString()).toContain("%PDF-1.4");
      expect(fetchMock.mock.calls[1][0]).toContain("https://api.cloudinary.com/v1_1/demo-cloud/raw/download?");
      expect(fetchMock.mock.calls[1][0]).toContain("type=authenticated");

      await storageService.deleteCV(saved.key);
    });
  });

  // 6. OpenAPI, Docs & Vercel Serverless Config
  describe("OpenAPI, Docs, MCP Timeout & Vercel Config", () => {
    test("openapi.json has valid base server URL (no /api/v1/api/), CSRF on feedback, draft-7 headers & /docs#errors", () => {
      const openapiPath = path.join(__dirname, "../public/openapi.json");
      const spec = JSON.parse(fs.readFileSync(openapiPath, "utf8"));

      expect(spec.servers[0].url).toBe("https://vnitjobs.me");
      for (const p of Object.keys(spec.paths)) {
        const joined = `${spec.servers[0].url}${p}`;
        expect(joined).not.toContain("/api/v1/api/");
      }

      const feedbackPost = spec.paths["/api/feedback"].post;
      expect(feedbackPost.parameters.some((p) => p.name === "x-csrf-token" && p.required)).toBe(true);
      expect(feedbackPost.responses["403"]).toBeDefined();

      const rateLimitHeaders = spec.components.responses.RateLimitError.headers;
      expect(rateLimitHeaders.RateLimit).toBeDefined();
      expect(rateLimitHeaders["RateLimit-Policy"]).toBeDefined();
      expect(rateLimitHeaders["Retry-After"]).toBeDefined();

      expect(spec.components.schemas.ProblemDetails.properties.type.example).toContain("/docs#errors");

      const docsPug = fs.readFileSync(path.join(__dirname, "../views/pages/docs.pug"), "utf8");
      expect(docsPug).toContain('section(id="errors")');
    });

    test("MCP SSE_TIMEOUT_MS < 30000, sentry exports flushSentry, and vercel.json includes default-cv pdf & frequency=all", () => {
      expect(mcpController.SSE_TIMEOUT_MS).toBeLessThan(30000);
      expect(typeof sentryUtil.flushSentry).toBe("function");

      const vercelCfg = JSON.parse(fs.readFileSync(path.join(__dirname, "../vercel.json"), "utf8"));
      const sameOriginRule = vercelCfg.headers.find((h) =>
        (h.headers || []).some((hdr) => hdr.key === "X-Frame-Options" && hdr.value === "SAMEORIGIN")
      );
      expect(sameOriginRule).toBeDefined();
      expect(sameOriginRule.source).toContain("candidate/profile/default-cv/pdf");
      expect(vercelCfg.crons[0].path).toBe("/api/cron/job-alerts?frequency=all");
    });
  });

  // 7. Pure Helpers: isJobPubliclyAvailable, mediaHelpers, verify-indexes, seed-templates
  describe("Shared Helpers & Seed Hygiene Rules", () => {
    test("isJobPubliclyAvailable enforces deletedAt, isDraft, employerActive, moderation, and deadline", () => {
      const now = new Date("2026-06-01T00:00:00Z");
      const baseJob = {
        deletedAt: null,
        isDraft: false,
        employerActive: true,
        moderation: JOB_MODERATION.VISIBLE,
        deadline: new Date("2026-07-01T00:00:00Z"),
      };

      expect(isJobPubliclyAvailable(baseJob, now)).toBe(true);
      expect(isJobPubliclyAvailable({ ...baseJob, deadline: null }, now)).toBe(true);
      expect(isJobPubliclyAvailable(null, now)).toBe(false);
      expect(isJobPubliclyAvailable({ ...baseJob, isDraft: true }, now)).toBe(false);
      expect(isJobPubliclyAvailable({ ...baseJob, deletedAt: new Date() }, now)).toBe(false);
      expect(isJobPubliclyAvailable({ ...baseJob, employerActive: false }, now)).toBe(false);
      expect(isJobPubliclyAvailable({ ...baseJob, moderation: JOB_MODERATION.HIDDEN }, now)).toBe(false);
      expect(isJobPubliclyAvailable({ ...baseJob, deadline: new Date("2026-05-01T00:00:00Z") }, now)).toBe(false);
    });

    test("resolveCompanyLogoUrl & resolveJobImages strip demo placeholders and preserve valid logos/images", () => {
      expect(resolveCompanyLogoUrl(null)).toBe("");
      expect(resolveCompanyLogoUrl({ companyName: "VNG", logo: { url: "/assets/images/demo/demo4.png" } })).toBe("");
      expect(resolveCompanyLogoUrl({ companyName: "VNG", logo: { url: "/assets/images/demo/demo123.png" } })).toBe("");
      expect(resolveCompanyLogoUrl({ companyName: "VNG", logo: { url: "/assets/images/demo/image1.png" } })).toBe("");
      expect(resolveCompanyLogoUrl({ companyName: "LG CNS Việt Nam", logo: { url: "/assets/images/demo/image1.png" } })).toBe(
        "/assets/images/demo/image1.png"
      );
      expect(resolveCompanyLogoUrl({ companyName: "FPT", logo: { url: "/uploads/logos/logo-123.webp" } })).toBe(
        "/uploads/logos/logo-123.webp"
      );

      const nonLgImgs = resolveJobImages(
        {
          images: [
            { url: "/assets/images/demo/demo1.png" },
            { url: "" },
            { url: "/uploads/jobs/job-1.webp" },
          ],
        },
        { companyName: "FPT Software" }
      );
      expect(nonLgImgs).toHaveLength(1);
      expect(nonLgImgs[0].url).toBe("/uploads/jobs/job-1.webp");

      const lgImgs = resolveJobImages(
        { images: [{ url: "/assets/images/demo/demo1.png" }] },
        { companyName: "LG CNS" }
      );
      expect(lgImgs).toHaveLength(1);
    });

    test("verify-indexes dynamically discovers all 17 Mongoose models & seed-templates cleans mismatched positions/text", () => {
      const models = getAllRegisteredModels();
      expect(models.length).toBe(17);

      expect(inferPositionFromTitle("Senior Backend Developer")).toBe("senior");
      expect(inferPositionFromTitle("Lead Frontend Architect")).toBe("manager");

      const cleanedReact = sanitizeSeededJobDescription(
        "<p>Yêu cầu thành thạo các kỹ năng: NodeJS JavaScript. Môi trường tốt.</p>",
        "Frontend Engineer (ReactJS, NextJS)",
        [{ name: "ReactJS" }, { name: "NextJS" }, { name: "TypeScript" }]
      );
      expect(cleanedReact).not.toContain("NodeJS JavaScript");
      expect(cleanedReact).toContain("ReactJS, NextJS, TypeScript");

      const cleanedGo = sanitizeSeededJobDescription(
        "<p>Kinh nghiệm Golang, CI/CD PostgreSQL.</p>",
        "Senior Golang Engineer",
        [{ name: "Golang" }, { name: "PostgreSQL" }]
      );
      expect(cleanedGo).toContain("CI/CD, PostgreSQL");

      const dottedSkills = [
        { name: "C#" },
        { name: ".NET Core" },
        { name: "Node.js" },
        { name: "PostgreSQL" },
        { name: "Docker" },
      ];
      const dottedClean =
        "<p>Yêu cầu thành thạo các kỹ năng: C#, .NET Core, Node.js, PostgreSQL, Docker. Môi trường tốt.</p>";
      const firstPassDotted = sanitizeSeededJobDescription(
        dottedClean,
        "Software Engineer (.NET Core, C#)",
        dottedSkills
      );
      expect(firstPassDotted).toBe(dottedClean);
      expect(
        sanitizeSeededJobDescription(firstPassDotted, "Software Engineer (.NET Core, C#)", dottedSkills)
      ).toBe(dottedClean);

      const mangledDotNet =
        "<p>Yêu cầu thành thạo các kỹ năng: C#, .NET Core, PostgreSQL, Docker.NET Core, PostgreSQL, Docker. Môi trường tốt.</p>";
      const healedDotNet = sanitizeSeededJobDescription(
        mangledDotNet,
        "Software Engineer (.NET Core, C#)",
        [{ name: "C#" }, { name: ".NET Core" }, { name: "PostgreSQL" }, { name: "Docker" }]
      );
      expect(healedDotNet).toBe(
        "<p>Yêu cầu thành thạo các kỹ năng: C#, .NET Core, PostgreSQL, Docker. Môi trường tốt.</p>"
      );
    });
  });
});

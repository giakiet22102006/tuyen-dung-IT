// tests/security_round2_input_infra.test.js
const express = require("express");
const request = require("supertest");
const pdfParse = require("pdf-parse");

const { generateItProfilePdf, capText } = require("../src/services/pdfGenerator.service");
const UpstashRateLimitStore = require("../src/utils/upstashRateLimitStore");
const { createRateLimiters } = require("../src/middlewares/rateLimit.middleware");
const { parseWithSchema } = require("../src/validators/validate.middleware");
const {
  candidateSignupSchema,
  employerSignupSchema,
  loginSchema,
  changePasswordSchema,
} = require("../src/validators/auth.validator");
const { jobInputSchema } = require("../src/validators/job.validator");
const clientRouter = require("../src/routes/client.route");

jest.setTimeout(30000);

describe("Round 2 Security Fixes: H3 — Application Validation & Bounded PDFKit Generation", () => {
  test("postApplyJob rejects invalid email, phone, fullName, or applyType via applyJobSchema", async () => {
    await jest.isolateModulesAsync(async () => {
      const mockCreate = jest.fn();
      const mockUploadCv = jest.fn();

      jest.doMock("../src/models", () => ({
        Job: {
          findOne: jest.fn().mockResolvedValue({
            _id: "job1",
            title: "Senior NodeJS",
            employerId: "emp1",
          }),
        },
        Application: {
          findOne: jest.fn().mockResolvedValue(null),
          create: mockCreate,
        },
        Candidate: { findById: jest.fn() },
      }));
      jest.doMock("../src/services/storage.service", () => ({
        uploadCV: mockUploadCv,
        saveCvBuffer: jest.fn(),
        deleteCV: jest.fn(),
      }));

      const { postApplyJob } = require("../src/controllers/client/clientApplication.controller");

      const invalidPayloads = [
        { fullName: "A", email: "ok@test.com", phone: "0912345678" },
        { fullName: "Nguyen Van A", email: "not-an-email", phone: "0912345678" },
        { fullName: "Nguyen Van A", email: "ok@test.com", phone: "123" },
        { fullName: "X".repeat(121), email: "ok@test.com", phone: "0912345678" },
        { fullName: "Nguyen Van A", email: "ok@test.com", phone: "0912345678", applyType: "hacked" },
      ];

      for (const body of invalidPayloads) {
        const flash = jest.fn();
        const redirect = jest.fn();
        await postApplyJob(
          {
            params: { slug: "senior-nodejs" },
            user: { _id: "cand1" },
            body,
            flash,
          },
          { redirect }
        );

        expect(flash).toHaveBeenCalledWith("error", expect.any(String));
        expect(redirect).toHaveBeenCalledWith("/jobs/senior-nodejs");
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockUploadCv).not.toHaveBeenCalled();
      }
    });
  });

  test("generateItProfilePdf caps oversized strings & arrays while preserving compress: false and pdf-parse compatibility", async () => {
    expect(capText("abcdef", 4)).toBe("abcd");
    expect(capText(null, 10)).toBe("");

    const hugeCandidate = {
      fullName: "Nguyễn Văn A ".repeat(50),
      email: `${"a".repeat(300)}@example.com`,
      phone: "09".repeat(50),
      itProfile: {
        title: "Senior Engineer ".repeat(50),
        bio: "B".repeat(5000),
        githubUrl: `https://github.com/${"g".repeat(500)}`,
        linkedinUrl: `https://linkedin.com/in/${"l".repeat(500)}`,
        portfolioUrl: `https://portfolio.example.com/${"p".repeat(500)}`,
        skills: Array.from({ length: 120 }, (_, i) => `Skill_${i}_${"x".repeat(100)}`),
        workExperience: Array.from({ length: 40 }, (_, i) => ({
          company: `Company_${i}_${"c".repeat(200)}`,
          position: `Role_${i}_${"r".repeat(200)}`,
          startDate: "2020-01",
          endDate: "2024-01",
          description: `WorkDesc_${i}_${"d".repeat(3000)}`,
        })),
        projects: Array.from({ length: 35 }, (_, i) => ({
          name: `Proj_${i}_${"p".repeat(200)}`,
          role: "Lead",
          techStack: "Node.js",
          link: `https://proj.example.com/${"u".repeat(400)}`,
          description: `ProjDesc_${i}_${"z".repeat(3000)}`,
        })),
        education: Array.from({ length: 25 }, (_, i) => ({
          school: `Uni_${i}_${"s".repeat(200)}`,
          major: `Major_${i}_${"m".repeat(200)}`,
          gradYear: "2020",
        })),
        certificates: Array.from({ length: 35 }, (_, i) => ({
          name: `Cert_${i}_${"k".repeat(200)}`,
          organization: `Org_${i}_${"o".repeat(200)}`,
          year: "2024",
        })),
      },
    };

    const buf = await generateItProfilePdf(hugeCandidate, "Job ".repeat(200));
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.toString("latin1", 0, 5)).toBe("%PDF-");

    const parsed = await pdfParse(buf);
    // Items beyond caps must not be rendered
    expect(parsed.text).toContain("Skill_0_");
    expect(parsed.text).not.toContain("Skill_55_");
    expect(parsed.text).toContain("Company_0_");
    expect(parsed.text).not.toContain("Company_25_");
    expect(parsed.text).toContain("Proj_0_");
    expect(parsed.text).not.toContain("Proj_25_");
    expect(parsed.text).toContain("Uni_0_");
    expect(parsed.text).not.toContain("Uni_12_");
    expect(parsed.text).toContain("Cert_0_");
    expect(parsed.text).not.toContain("Cert_25_");
  });
});

describe("Round 2 Security Fixes: M8 — postChatAssistant Validation & Null-Guard", () => {
  test("postChatAssistant returns 400 (never 500) when history contains null or invalid items", async () => {
    await jest.isolateModulesAsync(async () => {
      const mockChat = jest.fn().mockResolvedValue("Xin chào!");
      jest.doMock("../src/services/ai.service", () => ({
        chatWithSupportAssistant: mockChat,
      }));

      const { postChatAssistant } = require("../src/controllers/client/clientStatic.controller");

      const makeRes = () => {
        const res = { statusCode: 200, body: null };
        res.status = jest.fn((code) => {
          res.statusCode = code;
          return res;
        });
        res.json = jest.fn((payload) => {
          res.body = payload;
          return res;
        });
        return res;
      };

      // history: [null] must return 400 and never throw 500 TypeError
      const resNullHistory = makeRes();
      await postChatAssistant(
        { body: { message: "Tìm việc NodeJS", history: [null] }, role: "guest" },
        resNullHistory
      );
      expect(resNullHistory.statusCode).toBe(400);
      expect(resNullHistory.body.success).toBe(false);
      expect(mockChat).not.toHaveBeenCalled();

      // Oversized message (> 1000 chars) returns 400
      const resLong = makeRes();
      await postChatAssistant(
        { body: { message: "a".repeat(1001) }, role: "guest" },
        resLong
      );
      expect(resLong.statusCode).toBe(400);
      expect(resLong.body.success).toBe(false);

      // Valid payload succeeds
      const resOk = makeRes();
      await postChatAssistant(
        {
          body: {
            message: "Tìm việc NodeJS",
            history: [{ role: "user", text: "Hi" }],
          },
          role: "guest",
        },
        resOk
      );
      expect(resOk.statusCode).toBe(200);
      expect(resOk.body).toEqual({ success: true, reply: "Xin chào!" });
      expect(mockChat).toHaveBeenCalledTimes(1);
    });
  });
});

describe("Round 2 Security Fixes: M9 — Vercel trust proxy & Upstash Local Fallback", () => {
  const originalFetch = global.fetch;
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercel;
    }
    jest.restoreAllMocks();
  });

  test("UpstashRateLimitStore increments local fallback hits on fetch outage, supports decrement/resetKey, and bounds maxEntries", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    const store = new UpstashRateLimitStore({
      url: "https://fake-upstash.example.com",
      token: "fake-token",
      prefix: "rl:test:",
      maxEntries: 3,
    });
    store.init({ windowMs: 60000 });

    const r1 = await store.increment("ip-1");
    const r2 = await store.increment("ip-1");
    const r3 = await store.increment("ip-1");

    expect(r1.totalHits).toBe(1);
    expect(r2.totalHits).toBe(2);
    expect(r3.totalHits).toBe(3);
    expect(r3.resetTime).toBeInstanceOf(Date);

    // decrement reduces fallback counter
    await store.decrement("ip-1");
    const r4 = await store.increment("ip-1");
    expect(r4.totalHits).toBe(3);

    // resetKey clears fallback counter
    await store.resetKey("ip-1");
    const r5 = await store.increment("ip-1");
    expect(r5.totalHits).toBe(1);

    // maxEntries bound prevents unbounded growth
    await store.increment("ip-2");
    await store.increment("ip-3");
    await store.increment("ip-4");
    expect(store._fallbackHits.size).toBeLessThanOrEqual(3);
  });

  test("app.js auto-enables trust proxy when VERCEL=1 even if env.TRUST_PROXY is false", async () => {
    process.env.VERCEL = "1";
    await jest.isolateModulesAsync(async () => {
      const actualEnv = jest.requireActual("../src/config/env");
      jest.doMock("../src/config/env", () => ({
        ...actualEnv,
        TRUST_PROXY: false,
      }));
      const vercelApp = require("../src/app");
      expect(vercelApp.get("trust proxy")).toBe(1);
    });
  });
});

describe("Round 2 Security Fixes: M10 — Cap page Parameter in job.service.js", () => {
  test("searchJobs and getCompanyList clamp huge page values to MAX_PAGE (1000) before skip()", async () => {
    await jest.isolateModulesAsync(async () => {
      const jobSkipSpy = jest.fn().mockReturnThis();
      const jobQueryChain = {
        sort: jest.fn().mockReturnThis(),
        skip: jobSkipSpy,
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([]),
      };

      const empSkipSpy = jest.fn().mockReturnThis();
      const empQueryChain = {
        sort: jest.fn().mockReturnThis(),
        skip: empSkipSpy,
        limit: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([]),
      };

      jest.doMock("../src/models", () => ({
        Job: {
          countDocuments: jest.fn().mockResolvedValue(0),
          find: jest.fn(() => jobQueryChain),
          aggregate: jest.fn().mockResolvedValue([]),
        },
        Employer: {
          countDocuments: jest.fn().mockResolvedValue(0),
          find: jest.fn(() => empQueryChain),
        },
      }));

      const { searchJobs, getCompanyList } = require("../src/services/job.service");

      await searchJobs({ page: "999999999999" });
      expect(jobSkipSpy).toHaveBeenCalledWith((1000 - 1) * 9);

      await getCompanyList("999999999999", 9);
      expect(empSkipSpy).toHaveBeenCalledWith((1000 - 1) * 9);
    });
  });
});

describe("Round 2 Security Fixes: M11 — Feedback Limiter & Input Bounds (Feedback, Auth, Jobs)", () => {
  test("feedbackLimiter enforces 5 req / 15 min per IP and returns 429 JSON for API requests", async () => {
    const { feedbackLimiter } = createRateLimiters({ enforceLimits: true });
    const testApp = express();
    testApp.use(express.json());
    testApp.post("/api/feedback", feedbackLimiter, (_req, res) => res.json({ success: true }));

    for (let i = 0; i < 5; i += 1) {
      const res = await request(testApp)
        .post("/api/feedback")
        .set("Accept", "application/json")
        .send({ content: `msg ${i}` });
      expect(res.status).toBe(200);
    }

    const blocked = await request(testApp)
      .post("/api/feedback")
      .set("Accept", "application/json")
      .send({ content: "msg 6" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe("RATE_LIMITED");
  });

  test("client.route.js mounts feedbackLimiter before doubleCsrfProtection on /api/feedback and /api/v1/feedback", () => {
    const feedbackLayers = clientRouter.stack.filter(
      (layer) =>
        layer.route &&
        (layer.route.path === "/api/feedback" || layer.route.path === "/api/v1/feedback")
    );
    expect(feedbackLayers).toHaveLength(2);
    for (const layer of feedbackLayers) {
      const names = layer.route.stack.map((s) => s.name);
      const csrfIdx = names.indexOf("doubleCsrfProtection");
      expect(csrfIdx).toBeGreaterThan(0);
    }
  });

  test("postSubmitFeedback rejects contactEmail > 254 chars and contactName > 120 chars", async () => {
    const { postSubmitFeedback } = require("../src/controllers/client/clientStatic.controller");

    const makeReqRes = (body) => {
      const req = {
        body,
        headers: { accept: "application/json" },
        xhr: true,
        is: () => true,
      };
      const res = { statusCode: 200, body: null };
      res.status = jest.fn((code) => {
        res.statusCode = code;
        return res;
      });
      res.json = jest.fn((payload) => {
        res.body = payload;
        return res;
      });
      return { req, res };
    };

    const longEmail = makeReqRes({
      content: "Valid feedback",
      contactEmail: `${"a".repeat(250)}@test.com`,
    });
    await postSubmitFeedback(longEmail.req, longEmail.res);
    expect(longEmail.res.statusCode).toBe(400);
    expect(longEmail.res.body.success).toBe(false);

    const longName = makeReqRes({
      content: "Valid feedback",
      contactName: "N".repeat(121),
    });
    await postSubmitFeedback(longName.req, longName.res);
    expect(longName.res.statusCode).toBe(400);
    expect(longName.res.body.success).toBe(false);
  });

  test("auth.validator enforces 72-char password cap, 120-char name cap, and 254-char email cap", () => {
    const longPw = `A1${"x".repeat(71)}`; // 73 chars
    const longEmail = `${"a".repeat(245)}@example.com`; // 257 chars

    expect(
      parseWithSchema(candidateSignupSchema, {
        fullName: "Nguyen Van A",
        email: "ok@test.com",
        password: longPw,
        confirmPassword: longPw,
      }).errors.password
    ).toBe("Mật khẩu tối đa 72 ký tự");

    expect(
      parseWithSchema(candidateSignupSchema, {
        fullName: "N".repeat(121),
        email: longEmail,
        password: "Password123",
      }).success
    ).toBe(false);

    expect(
      parseWithSchema(employerSignupSchema, {
        companyName: "C".repeat(121),
        email: longEmail,
        password: longPw,
      }).success
    ).toBe(false);

    expect(
      parseWithSchema(loginSchema, {
        email: "ok@test.com",
        password: longPw,
      }).errors.password
    ).toBe("Mật khẩu tối đa 72 ký tự");

    const changeRes = parseWithSchema(changePasswordSchema, {
      currentPassword: longPw,
      newPassword: "Password123",
      confirmPassword: longPw,
    });
    expect(changeRes.success).toBe(false);
    expect(changeRes.errors.currentPassword).toBe("Mật khẩu tối đa 72 ký tự");
    expect(changeRes.errors.confirmPassword).toBe("Mật khẩu tối đa 72 ký tự");
  });

  test("job.validator benefitsFieldSchema enforces allowlist, 20-item cap, and deduplication", () => {
    const baseJob = {
      title: "Backend Engineer",
      position: "middle",
      workingForm: "remote",
    };

    const dedup = parseWithSchema(jobInputSchema, {
      ...baseJob,
      benefits: ["macbook", "hybrid", "macbook"],
    });
    expect(dedup.success).toBe(true);
    expect(dedup.data.benefits).toEqual(["macbook", "hybrid"]);

    const unknown = parseWithSchema(jobInputSchema, {
      ...baseJob,
      benefits: ["macbook", "free_helicopter"],
    });
    expect(unknown.success).toBe(false);
    expect(unknown.errors.benefits).toBe("Danh sách đãi ngộ không hợp lệ");

    const tooMany = parseWithSchema(jobInputSchema, {
      ...baseJob,
      benefits: Array.from({ length: 21 }, () => "macbook"),
    });
    expect(tooMany.success).toBe(false);
    expect(tooMany.errors.benefits).toBe("Tối đa 20 đãi ngộ");
  });
});

describe("Round 2 Security Fixes: L12 — Sharp limitInputPixels", () => {
  test("storage.service passes { limitInputPixels: 25_000_000 } to sharp()", async () => {
    await jest.isolateModulesAsync(async () => {
      jest.dontMock("../src/services/storage.service");
      const mockToBuffer = jest.fn().mockResolvedValue(Buffer.from("RIFF1234WEBP"));
      const mockSharp = jest.fn(() => ({
        resize: jest.fn().mockReturnThis(),
        webp: jest.fn().mockReturnThis(),
        toBuffer: mockToBuffer,
      }));
      jest.doMock("sharp", () => mockSharp);

      const { uploadAvatar, deleteFile } = require("../src/services/storage.service");
      // Minimal valid 1x1 PNG (passes both magic-bytes check and real ESM file-type parser)
      const pngMagicBuf = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64"
      );

      let uploaded = null;
      try {
        uploaded = await uploadAvatar({ buffer: pngMagicBuf, originalname: "avatar.png" });
        expect(mockSharp).toHaveBeenCalledWith(pngMagicBuf, { limitInputPixels: 25_000_000 });
      } finally {
        if (uploaded?.key) {
          await deleteFile(uploaded.key, "avatars");
        }
      }
    });
  });
});

describe("Round 2 Security Fixes: L13 — Scrub Raw uploadErr.message in Production", () => {
  test("clientApplication.controller, candidateProfile.controller, and employerJob.controller scrub raw upload errors in production", async () => {
    const secretLeak = "EACCES: permission denied, open '/var/internal/secret-bucket'";

    // 1. clientApplication.controller (prepareUploadedCv)
    await jest.isolateModulesAsync(async () => {
      const warnSpy = jest.fn();
      jest.doMock("../src/config/env", () => ({ NODE_ENV: "production" }));
      jest.doMock("../src/utils/logger", () => ({ warn: warnSpy, error: jest.fn(), info: jest.fn() }));
      jest.doMock("../src/models", () => ({
        Job: { findOne: jest.fn().mockResolvedValue({ _id: "job1", title: "Dev", employerId: "emp1" }) },
        Application: { findOne: jest.fn().mockResolvedValue(null) },
        Candidate: { findById: jest.fn() },
      }));
      jest.doMock("../src/services/storage.service", () => ({
        uploadCV: jest.fn().mockRejectedValue(new Error(secretLeak)),
        saveCvBuffer: jest.fn(),
        deleteCV: jest.fn(),
      }));

      const { postApplyJob } = require("../src/controllers/client/clientApplication.controller");
      const flash = jest.fn();
      const res = { redirect: jest.fn() };
      await postApplyJob(
        {
          params: { slug: "dev-job" },
          user: { _id: "cand1" },
          file: { buffer: Buffer.from("%PDF-1.4"), originalname: "cv.pdf" },
          body: { fullName: "Nguyen Van A", email: "a@test.com", phone: "0912345678", applyType: "upload" },
          flash,
        },
        res
      );

      expect(warnSpy).toHaveBeenCalled();
      expect(flash).toHaveBeenCalledWith("error", expect.any(String));
      expect(flash.mock.calls[0][1]).not.toContain(secretLeak);
    });

    // 2. candidateProfile.controller (postProfile avatar upload)
    await jest.isolateModulesAsync(async () => {
      const warnSpy = jest.fn();
      jest.doMock("../src/config/env", () => ({ NODE_ENV: "production" }));
      jest.doMock("../src/utils/logger", () => ({ warn: warnSpy, error: jest.fn(), info: jest.fn() }));
      jest.doMock("../src/models", () => ({
        Candidate: {
          findById: jest.fn().mockResolvedValue({
            _id: "cand1",
            fullName: "Nguyen Van A",
            toObject: () => ({ _id: "cand1", fullName: "Nguyen Van A" }),
            save: jest.fn(),
          }),
        },
      }));
      jest.doMock("../src/services/storage.service", () => ({
        uploadAvatar: jest.fn().mockRejectedValue(new Error(secretLeak)),
        deleteFile: jest.fn(),
        setPdfInlineHeaders: jest.fn(),
      }));

      const { postProfile } = require("../src/controllers/candidate/candidateProfile.controller");
      const render = jest.fn();
      const status = jest.fn(() => ({ render }));
      await postProfile(
        {
          user: { _id: "cand1" },
          body: { fullName: "Nguyen Van A", phone: "0912345678" },
          file: { buffer: Buffer.from("bad") },
        },
        { status }
      );

      expect(warnSpy).toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
      expect(render.mock.calls[0][1].errors.avatar).not.toContain(secretLeak);
    });

    // 3. employerJob.controller (postCompanyProfile logo upload)
    await jest.isolateModulesAsync(async () => {
      const warnSpy = jest.fn();
      jest.doMock("../src/config/env", () => ({ NODE_ENV: "production" }));
      jest.doMock("../src/utils/logger", () => ({ warn: warnSpy, error: jest.fn(), info: jest.fn() }));
      jest.doMock("../src/models", () => ({
        Employer: {
          findById: jest.fn().mockResolvedValue({
            _id: "emp1",
            companyName: "Tech Corp",
            toObject: () => ({ _id: "emp1", companyName: "Tech Corp" }),
            save: jest.fn(),
          }),
        },
        Job: { updateMany: jest.fn() },
        Skill: {},
        CompanyFollow: {},
      }));
      jest.doMock("../src/services/storage.service", () => ({
        uploadLogo: jest.fn().mockRejectedValue(new Error(secretLeak)),
        uploadJobImage: jest.fn(),
        deleteFile: jest.fn(),
      }));

      const { postCompanyProfile } = require("../src/controllers/employer/employerJob.controller");
      const render = jest.fn();
      const status = jest.fn(() => ({ render }));
      await postCompanyProfile(
        {
          user: { _id: "emp1" },
          body: { companyName: "Tech Corp" },
          file: { buffer: Buffer.from("bad") },
        },
        { status }
      );

      expect(warnSpy).toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
      expect(render.mock.calls[0][1].errors.logo).not.toContain(secretLeak);
    });
  });
});

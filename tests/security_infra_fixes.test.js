// tests/security_infra_fixes.test.js
const fs = require("fs");
const path = require("path");
const EventEmitter = require("events");
const { Writable } = require("stream");
const request = require("supertest");
const pinoHttp = require("pino-http");

const env = require("../src/config/env");
const app = require("../src/app");
const { createLogger, redactUrlSecrets } = require("../src/utils/logger");
const {
  httpSerializers,
  redactUrlSecrets: redactUrlFromMiddleware,
} = require("../src/middlewares/requestContext.middleware");
const {
  getMcp,
  postMcp,
  MAX_SSE_PER_IP,
  MAX_BATCH_SIZE,
  getActiveSseStats,
} = require("../src/controllers/mcp.controller");
const { checkPdf } = require("../src/services/storage.service");
const adminArticleController = require("../src/controllers/admin/adminArticle.controller");
const blogService = require("../src/services/blog.service");
const aiService = require("../src/services/ai.service");

describe("Security Infra Fixes: Env & Docker Hardening [MEDIUM #8]", () => {
  const baseProdEnv = {
    NODE_ENV: "production",
    MONGODB_URI: "mongodb://user:pass@localhost:27017/vn_itjobs?authSource=admin",
    COOKIE_SECRET: "a9f8c7d6e5b4a3928172635445362718a9f8c7d6e5b4a392",
    JWT_SECRET: "b8e7d6c5f4a3928172635445362718b8e7d6c5f4a3928172",
    ADMIN_JWT_SECRET: "c7d6e5f4a3b2918273645546372819c7d6e5f4a3b2918273",
  };

  test("env exports envSchema and validateEnv while preserving existing env properties", () => {
    expect(typeof env.PORT).toBe("number");
    expect(typeof env.MONGODB_URI).toBe("string");
    expect(typeof env.validateEnv).toBe("function");
    expect(env.envSchema).toBeDefined();
  });

  test("validateEnv accepts strong random secrets in production", () => {
    const result = env.validateEnv(baseProdEnv);
    expect(result.success).toBe(true);
  });

  test.each([
    ["COOKIE_SECRET", "docker_local_dev_cookie_secret_change_in_prod_32c"],
    ["JWT_SECRET", "super_secret_change_me_please_12345678901234567890"],
    ["ADMIN_JWT_SECRET", "ADMIN_CHANGEME_SECRET_VALUE_12345678901234567890"],
    ["COOKIE_SECRET", "your_secret_value_should_be_rejected_in_prod_32chars"],
    ["JWT_SECRET", "my_test_secret_value_should_be_rejected_in_prod_32c"],
  ])("validateEnv rejects weak placeholder marker in %s under production", (key, weakValue) => {
    const result = env.validateEnv({
      ...baseProdEnv,
      [key]: weakValue,
    });
    expect(result.success).toBe(false);
    const paths = result.error.issues.map((i) => i.path.join("."));
    expect(paths).toContain(key);
  });

  test("validateEnv allows test/dev secrets when NODE_ENV is not production", () => {
    const result = env.validateEnv({
      ...baseProdEnv,
      NODE_ENV: "test",
      COOKIE_SECRET: "test_secret_cookie_value_at_least_32_characters_long",
    });
    expect(result.success).toBe(true);
  });

  test("docker-compose.yml requires secrets and MongoDB root auth without hardcoded fallbacks", () => {
    const composePath = path.join(__dirname, "../docker-compose.yml");
    const content = fs.readFileSync(composePath, "utf8");

    expect(content).not.toContain("docker_local_dev_");
    expect(content).toContain("${COOKIE_SECRET:?COOKIE_SECRET must be set}");
    expect(content).toContain("${JWT_SECRET:?JWT_SECRET must be set}");
    expect(content).toContain("${ADMIN_JWT_SECRET:?ADMIN_JWT_SECRET must be set}");
    expect(content).toContain("MONGO_INITDB_ROOT_USERNAME: ${MONGO_ROOT_USER:?MONGO_ROOT_USER must be set}");
    expect(content).toContain("MONGO_INITDB_ROOT_PASSWORD: ${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD must be set}");
    expect(content).toContain("--authenticationDatabase admin");
  });
});

describe("Security Infra Fixes: Log URL & Location Redaction [MEDIUM #5]", () => {
  test("redactUrlSecrets is exported from logger and middleware and scrubs sensitive query params", () => {
    expect(redactUrlSecrets).toBe(redactUrlFromMiddleware);

    expect(redactUrlSecrets("/reset-password?token=abc123&email=dev@vnitjobs.vn")).toBe(
      "/reset-password?token=[Redacted]&email=dev@vnitjobs.vn"
    );
    expect(
      redactUrlSecrets(
        "https://vnitjobs.vn/auth/callback?code=oauth-secret-code&resetToken=rt999&otp=123456&state=ok"
      )
    ).toBe("https://vnitjobs.vn/auth/callback?code=[Redacted]&resetToken=[Redacted]&otp=[Redacted]&state=ok");
    expect(
      redactUrlSecrets("/api?secret=s1&password=p2&key=k3&access_token=at4&page=1")
    ).toBe("/api?secret=[Redacted]&password=[Redacted]&key=[Redacted]&access_token=[Redacted]&page=1");
    expect(redactUrlSecrets("/jobs?keyword=nodejs&city=ha-noi")).toBe("/jobs?keyword=nodejs&city=ha-noi");
    expect(redactUrlSecrets("")).toBe("");
    expect(redactUrlSecrets(null)).toBeNull();
  });

  test("httpSerializers scrub req.url and res.headers.location", () => {
    const serializedReq = httpSerializers.req({
      method: "GET",
      url: "/candidate/reset?token=super-secret-token&email=a@b.com",
    });
    expect(serializedReq.url).toBe("/candidate/reset?token=[Redacted]&email=a@b.com");

    const serializedRes = httpSerializers.res({
      statusCode: 302,
      headers: {
        location: "/candidate/verify?otp=654321&code=xyz&next=/profile",
        "content-type": "text/html",
      },
    });
    expect(serializedRes.headers.location).toBe("/candidate/verify?otp=[Redacted]&code=[Redacted]&next=/profile");
    expect(serializedRes.headers["content-type"]).toBe("text/html");
  });

  test("pino-http with httpSerializers never leaks query tokens or Location tokens into JSON logs", () => {
    const chunks = [];
    const destination = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(chunk.toString("utf8"));
        cb();
      },
    });
    const testLogger = createLogger({ level: "info" }, destination);
    const middleware = pinoHttp({
      logger: testLogger,
      serializers: httpSerializers,
    });

    const req = new EventEmitter();
    req.method = "GET";
    req.url = "/auth/callback?code=top-secret-oauth-code&token=secret-tok";
    req.headers = { host: "localhost" };
    req.connection = { remoteAddress: "127.0.0.1", remotePort: 12345 };

    const res = new EventEmitter();
    res.statusCode = 302;
    res.getHeaders = () => ({ location: "/reset?resetToken=ultra-secret-reset" });
    res.getHeader = (k) => (k.toLowerCase() === "location" ? "/reset?resetToken=ultra-secret-reset" : undefined);

    middleware(req, res, () => {});
    res.emit("finish");

    const rawLog = chunks.join("");
    expect(rawLog).not.toContain("top-secret-oauth-code");
    expect(rawLog).not.toContain("secret-tok");
    expect(rawLog).not.toContain("ultra-secret-reset");
    expect(rawLog).toContain("[Redacted]");
  });
});

describe("Security Infra Fixes: MCP SSE Concurrency Cap & Batch Limit [LOW #9]", () => {
  function createMockSsePair(ip = "203.0.113.10") {
    const req = new EventEmitter();
    req.ip = ip;
    req.get = (header) => (header.toLowerCase() === "accept" ? "text/event-stream" : "");

    const res = new EventEmitter();
    res.writableEnded = false;
    res.statusCode = 200;
    res.jsonBody = null;
    res.writeHead = jest.fn((code) => {
      res.statusCode = code;
    });
    res.write = jest.fn();
    res.end = jest.fn(() => {
      res.writableEnded = true;
    });
    res.status = jest.fn((code) => {
      res.statusCode = code;
      return res;
    });
    res.json = jest.fn((body) => {
      res.jsonBody = body;
      return res;
    });
    return { req, res };
  }

  test("enforces MAX_SSE_PER_IP with 429 JSON error and decrements exactly once on close", () => {
    const ip = "198.51.100.77";
    const streams = [];

    for (let i = 0; i < MAX_SSE_PER_IP; i += 1) {
      const pair = createMockSsePair(ip);
      getMcp(pair.req, pair.res);
      expect(pair.res.writeHead).toHaveBeenCalledWith(200, expect.any(Object));
      streams.push(pair);
    }

    expect(getActiveSseStats().byIp[ip]).toBe(MAX_SSE_PER_IP);

    // 4th concurrent SSE from same IP must return 429
    const blocked = createMockSsePair(ip);
    getMcp(blocked.req, blocked.res);
    expect(blocked.res.status).toHaveBeenCalledWith(429);
    expect(blocked.res.jsonBody).toMatchObject({
      jsonrpc: "2.0",
      error: { code: -32000 },
    });

    // Double close on first stream must decrement only once
    streams[0].req.emit("close");
    streams[0].res.emit("close");
    expect(getActiveSseStats().byIp[ip]).toBe(MAX_SSE_PER_IP - 1);

    // A new stream can now connect
    const replacement = createMockSsePair(ip);
    getMcp(replacement.req, replacement.res);
    expect(replacement.res.writeHead).toHaveBeenCalledWith(200, expect.any(Object));
    expect(getActiveSseStats().byIp[ip]).toBe(MAX_SSE_PER_IP);

    // Clean up all remaining streams
    streams.slice(1).forEach(({ req }) => req.emit("close"));
    replacement.req.emit("close");
    expect(getActiveSseStats().byIp[ip]).toBeUndefined();
    expect(getActiveSseStats().total).toBe(0);
  });

  test("rejects MCP JSON-RPC batch larger than MAX_BATCH_SIZE", async () => {
    const oversizedBatch = Array.from({ length: MAX_BATCH_SIZE + 1 }, (_, i) => ({
      jsonrpc: "2.0",
      id: i + 1,
      method: "ping",
    }));
    const req = { body: oversizedBatch };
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

    await postMcp(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.error.message).toContain(`(${MAX_BATCH_SIZE})`);
  });
});

describe("Security Infra Fixes: Tighter CSP & Stronger checkPdf [LOW #14]", () => {
  test("CSP script-src excludes cdn.jsdelivr.net and pins exact Chart.js URL", async () => {
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);

    const csp = res.headers["content-security-policy"] || "";
    const scriptSrc = (csp.match(/script-src\s+([^;]+)/) || [])[1] || "";
    const styleSrc = (csp.match(/style-src\s+([^;]+)/) || [])[1] || "";
    const fontSrc = (csp.match(/font-src\s+([^;]+)/) || [])[1] || "";

    expect(scriptSrc).not.toContain("cdn.jsdelivr.net");
    expect(scriptSrc).toContain("https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js");
    expect(scriptSrc).not.toMatch(/https:\/\/cdnjs\.cloudflare\.com(?:\s|$)/);
    expect(styleSrc).toContain("https://cdnjs.cloudflare.com");
    expect(fontSrc).toContain("https://cdnjs.cloudflare.com");
  });

  test("views/admin/dashboard.pug loads Chart.js with SRI integrity, crossorigin and referrerpolicy", () => {
    const viewPath = path.join(__dirname, "../views/admin/dashboard.pug");
    const content = fs.readFileSync(viewPath, "utf8");
    expect(content).toContain(
      'script(src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js" integrity="sha384-bs/nf9FbdNouRbMiFcrcZfLXYPKiPaGVGplVbv7dLGECccEXDW+S3zjqSKR5ZEaD" crossorigin="anonymous" referrerpolicy="no-referrer")'
    );
  });

  test("checkPdf accepts valid minimal PDF and rejects active actions and hex-escaped /#4A#53", async () => {
    const minimalValidPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF");
    expect(await checkPdf(minimalValidPdf)).toBe(true);

    // Benign URL mentioning JavaScript inside a CV should still pass
    const pdfWithBenignUrl = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /URI (https://developer.mozilla.org/en-US/docs/Web/JavaScript) >>\nendobj\n%%EOF"
    );
    expect(await checkPdf(pdfWithBenignUrl)).toBe(true);

    const maliciousPayloads = [
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /OpenAction 2 0 R >>\nendobj\n%%EOF",
      "%PDF-1.4\n1 0 obj\n<< /Type /Page /AA << /O 3 0 R >> >>\nendobj\n%%EOF",
      "%PDF-1.4\n1 0 obj\n<< /S /GoToR /F (evil.pdf) >>\nendobj\n%%EOF",
      "%PDF-1.4\n1 0 obj\n<< /S /SubmitForm /F (https://evil.test/steal) >>\nendobj\n%%EOF",
      "%PDF-1.4\n1 0 obj\n<< /S /ImportData /F (file.fdf) >>\nendobj\n%%EOF",
      // Hex-escaped /JS -> /#4A#53
      "%PDF-1.4\n1 0 obj\n<< /S /#4A#53 /#4A#53 (app.alert(1)) >>\nendobj\n%%EOF",
      // Partial hex-escaped /OpenAction -> /Open#41ction
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Open#41ction 2 0 R >>\nendobj\n%%EOF",
    ];

    for (const payload of maliciousPayloads) {
      expect(await checkPdf(Buffer.from(payload))).toBe(false);
    }
  });
});

describe("Security Infra Fixes: Scrub Raw err.message in Production [LOW #13]", () => {
  const originalNodeEnv = env.NODE_ENV;

  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
    jest.restoreAllMocks();
  });

  test("adminArticle.controller scrubs raw err.message across handlers when NODE_ENV === production", async () => {
    env.NODE_ENV = "production";
    const secretLeak = "ECONNREFUSED_INTERNAL_MONGO_10.0.0.42:27017";

    jest.spyOn(blogService, "createArticle").mockRejectedValue(new Error(secretLeak));
    jest.spyOn(blogService, "updateArticle").mockRejectedValue(new Error(secretLeak));
    jest.spyOn(blogService, "toggleArticlePublish").mockRejectedValue(new Error(secretLeak));
    jest.spyOn(blogService, "getArticleById").mockRejectedValue(new Error(secretLeak));
    jest.spyOn(aiService, "generateArticleWithAi").mockRejectedValue(new Error(secretLeak));
    jest.spyOn(aiService, "curateArticleFromSourceWithAi").mockRejectedValue(new Error(secretLeak));

    const makeFlashReqRes = (body = {}, params = {}, jsonMode = false) => {
      const flashMessages = [];
      const req = {
        body,
        params,
        headers: jsonMode ? { accept: "application/json" } : {},
        xhr: jsonMode,
        admin: { _id: "admin1" },
        ip: "127.0.0.1",
        flash: jest.fn((type, msg) => flashMessages.push({ type, msg })),
      };
      const res = {
        locals: { adminPath: "admin" },
        statusCode: 200,
        jsonBody: null,
        redirectUrl: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.jsonBody = payload;
          return this;
        },
        redirect(url) {
          this.redirectUrl = url;
          return this;
        },
      };
      return { req, res, flashMessages };
    };

    // postCreate
    const c1 = makeFlashReqRes({ title: "T", summary: "S", content: "C" });
    await adminArticleController.postCreate(c1.req, c1.res);
    expect(c1.flashMessages[0].msg).not.toContain(secretLeak);

    // postEdit
    const c2 = makeFlashReqRes({ title: "T", summary: "S", content: "C" }, { id: "art1" });
    await adminArticleController.postEdit(c2.req, c2.res);
    expect(c2.flashMessages[0].msg).not.toContain(secretLeak);

    // postTogglePublish (JSON)
    const c3 = makeFlashReqRes({}, { id: "art1" }, true);
    await adminArticleController.postTogglePublish(c3.req, c3.res);
    expect(c3.res.statusCode).toBe(400);
    expect(c3.res.jsonBody.message).not.toContain(secretLeak);

    // postDelete
    const c4 = makeFlashReqRes({}, { id: "art1" });
    await adminArticleController.postDelete(c4.req, c4.res);
    expect(c4.flashMessages[0].msg).not.toContain(secretLeak);

    // postAiGenerate
    const c5 = makeFlashReqRes({ topic: "Node.js Streams" }, {}, true);
    await adminArticleController.postAiGenerate(c5.req, c5.res);
    expect(c5.res.statusCode).toBe(500);
    expect(c5.res.jsonBody.message).not.toContain(secretLeak);

    // postAiCurate
    const c6 = makeFlashReqRes({ rawContent: "Some raw article text" }, {}, true);
    await adminArticleController.postAiCurate(c6.req, c6.res);
    expect(c6.res.statusCode).toBe(500);
    expect(c6.res.jsonBody.message).not.toContain(secretLeak);
  });

  test("clientApplication.controller scrubs PDF generation err.message in production", async () => {
    const secretLeak = "ENOENT: /internal/fonts/Roboto.ttf";
    await jest.isolateModulesAsync(async () => {
      jest.doMock("../src/config/env", () => ({ NODE_ENV: "production" }));
      jest.doMock("../src/models", () => ({
        Job: { findOne: jest.fn().mockResolvedValue({ _id: "job1", title: "Backend Dev", employerId: "emp1" }) },
        Application: { findOne: jest.fn().mockResolvedValue(null) },
        Candidate: {
          findById: jest.fn().mockResolvedValue({
            _id: "cand1",
            fullName: "Dev User",
            itProfile: { title: "Node.js Dev", skills: ["Node.js"] },
          }),
        },
      }));
      jest.doMock("../src/services/pdfGenerator.service", () => ({
        generateItProfilePdf: jest.fn().mockRejectedValue(new Error(secretLeak)),
      }));

      const { postApplyJob } = require("../src/controllers/client/clientApplication.controller");
      const flashMessages = [];
      const req = {
        params: { slug: "backend-dev" },
        user: { _id: "cand1" },
        body: { fullName: "Dev User", email: "dev@test.com", phone: "0901234567", applyType: "it_profile" },
        flash: jest.fn((type, msg) => flashMessages.push({ type, msg })),
      };
      const res = { redirect: jest.fn() };

      await postApplyJob(req, res);
      expect(flashMessages.length).toBe(1);
      expect(flashMessages[0].msg).not.toContain(secretLeak);
      expect(flashMessages[0].msg).toContain("Không thể tạo file CV từ hồ sơ IT Profile");
    });
  });

  test("mail.service sendInterviewInvitationEmail scrubs raw SMTP err.message in production", async () => {
    const secretLeak = "535-5.7.8 SMTP AUTH credential internal trace";
    await jest.isolateModulesAsync(async () => {
      jest.doMock("../src/config/env", () => ({
        NODE_ENV: "production",
        SMTP_HOST: "smtp.example.com",
        SMTP_PORT: 587,
        SMTP_USER: "mailer@example.com",
        SMTP_PASS: "app-password",
        SMTP_FROM: "VN.ITJobs <noreply@vnitjobs.vn>",
        LOG_LEVEL: "silent",
      }));
      jest.doMock("nodemailer", () => ({
        createTransport: jest.fn(() => ({
          sendMail: jest.fn().mockRejectedValue(new Error(secretLeak)),
        })),
      }));

      const mailService = require("../src/services/mail.service");
      await expect(
        mailService.sendInterviewInvitationEmail({
          toEmail: "cand@example.com",
          candidateName: "Nguyen Van A",
          companyName: "Tech Corp",
          jobTitle: "Senior Backend",
          content: "Moi phong van",
        })
      ).rejects.toThrow("Không thể gửi email thư mời phỏng vấn lúc này. Vui lòng thử lại sau.");

      try {
        await mailService.sendInterviewInvitationEmail({
          toEmail: "cand@example.com",
          candidateName: "Nguyen Van A",
          companyName: "Tech Corp",
          jobTitle: "Senior Backend",
          content: "Moi phong van",
        });
      } catch (err) {
        expect(err.message).not.toContain(secretLeak);
      }
    });
  });
});

// tests/security_round3_ssrf_log_crypto.test.js
const { Writable } = require("stream");
const fs = require("fs");
const path = require("path");
const express = require("express");
const request = require("supertest");

describe("Round 3 Security Fixes — SSRF, Logging, Crypto, PDF, Multer, OTP & Admin Guardrails", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("M3 — SSRF safeFetch IPv6 Transition Ranges & Standard Ports", () => {
    const { isPrivateOrReservedIp, isSafeExternalUrl } = require("../src/services/ai/safeFetch");

    test("blocks all private, reserved, and transition IPv6 ranges (including compressed & embedded IPv4)", () => {
      const blockedIpv6 = [
        "::",
        "::1",
        "0:0:0:0:0:0:0:0",
        "0:0:0:0:0:0:0:1",
        "::127.0.0.1",
        "0:0:0:0:0:0:7f00:1",
        "::ffff:127.0.0.1",
        "::ffff:10.0.0.5",
        "::ffff:169.254.169.254",
        "0:0:0:0:0:ffff:7f00:1",
        "64:ff9b::127.0.0.1",
        "64:ff9b::7f00:1",
        "64:ff9b:1::1",
        "100::1",
        "2001::1",
        "2001:db8::1",
        "2002:7f00:0001::1",
        "fc00::1",
        "fd12:3456:789a::1",
        "fe80::1",
        "febf::1",
        "ff02::1",
        "[::1]",
      ];

      for (const ip of blockedIpv6) {
        expect(isPrivateOrReservedIp(ip)).toBe(true);
      }
    });

    test("allows public IPv6 and public IPv4-mapped IPv6 addresses", () => {
      expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
      expect(isPrivateOrReservedIp("2001:4860:4860::8888")).toBe(false);
      expect(isPrivateOrReservedIp("::ffff:93.184.216.34")).toBe(false);
    });

    test("restricts isSafeExternalUrl to standard HTTP/HTTPS ports (80/443)", () => {
      expect(isSafeExternalUrl("https://example.com/article")).toBe(true);
      expect(isSafeExternalUrl("http://example.com/article")).toBe(true);
      expect(isSafeExternalUrl("http://example.com:80/article")).toBe(true);
      expect(isSafeExternalUrl("https://example.com:443/article")).toBe(true);

      expect(isSafeExternalUrl("http://example.com:8080/article")).toBe(false);
      expect(isSafeExternalUrl("https://example.com:8443/article")).toBe(false);
      expect(isSafeExternalUrl("http://example.com:6379/")).toBe(false);
      expect(isSafeExternalUrl("http://[2002:7f00:1::1]/admin")).toBe(false);
      expect(isSafeExternalUrl("http://[64:ff9b::127.0.0.1]/admin")).toBe(false);
    });
  });

  describe("M4 + L6 — src/app.js Log Secret Redaction & Tighter CSP frame-src", () => {
    test("CSP frame-src removes wildcard https://*.google.com while keeping explicit Google origins", async () => {
      const app = require("../src/app");
      const res = await request(app).get("/healthz");
      expect(res.status).toBe(200);

      const csp = res.headers["content-security-policy"] || "";
      const frameSrc = (csp.match(/frame-src\s+([^;]+)/) || [])[1] || "";
      expect(frameSrc).not.toContain("https://*.google.com");
      expect(frameSrc).toContain("'self'");
      expect(frameSrc).toContain("https://www.google.com");
      expect(frameSrc).toContain("https://maps.google.com");
      expect(frameSrc).toContain("https://accounts.google.com");
    });

    test("src/app.js redacts req.originalUrl in error logs and passes req.path to captureException", () => {
      const appSource = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
      expect(appSource).toContain("const { logger, redactUrlSecrets } = require(\"./utils/logger\")");
      expect(appSource).toContain("path: redactUrlSecrets(req.originalUrl)");
      expect(appSource).toContain("captureException(err, { reqId: req.id, path: req.path })");
    });
  });

  describe("M5 — Expanded Pino REDACT_PATHS", () => {
    test("compiles cleanly in Pino and redacts top-level and deep sensitive fields", () => {
      const { createLogger, REDACT_PATHS } = require("../src/utils/logger");

      expect(REDACT_PATHS).toEqual(
        expect.arrayContaining([
          "password",
          "token",
          "secret",
          "otp",
          "otpCode",
          "resetToken",
          "apiKey",
          "access_token",
          "refresh_token",
          "req.body.password",
          "req.body.newPassword",
          "req.body.currentPassword",
          "*.*.password",
          "*.*.token",
          "*.*.secret",
          "*.*.authorization",
        ])
      );

      const chunks = [];
      const destination = new Writable({
        write(chunk, _enc, cb) {
          chunks.push(chunk.toString("utf8"));
          cb();
        },
      });

      const log = createLogger({ level: "info" }, destination);
      log.info(
        {
          password: "top-secret-password",
          token: "top-secret-token",
          secret: "top-secret-val",
          otp: "123456",
          otpCode: "654321",
          resetToken: "reset-tok-999",
          apiKey: "api-key-999",
          access_token: "acc-tok-999",
          refresh_token: "ref-tok-999",
          req: {
            body: {
              password: "body-password",
              newPassword: "body-new-password",
              currentPassword: "body-current-password",
            },
          },
          nested: {
            deep: {
              password: "deep-password",
              token: "deep-token",
              secret: "deep-secret",
              authorization: "Bearer deep-jwt",
            },
          },
        },
        "Redaction check"
      );

      const output = chunks.join("");
      const parsed = JSON.parse(output);
      expect(parsed.password).toBe("[Redacted]");
      expect(parsed.token).toBe("[Redacted]");
      expect(parsed.secret).toBe("[Redacted]");
      expect(parsed.otp).toBe("[Redacted]");
      expect(parsed.otpCode).toBe("[Redacted]");
      expect(parsed.resetToken).toBe("[Redacted]");
      expect(parsed.apiKey).toBe("[Redacted]");
      expect(parsed.access_token).toBe("[Redacted]");
      expect(parsed.refresh_token).toBe("[Redacted]");
      expect(parsed.req.body.password).toBe("[Redacted]");
      expect(parsed.req.body.newPassword).toBe("[Redacted]");
      expect(parsed.req.body.currentPassword).toBe("[Redacted]");
      expect(parsed.nested.deep.password).toBe("[Redacted]");
      expect(parsed.nested.deep.token).toBe("[Redacted]");
      expect(parsed.nested.deep.secret).toBe("[Redacted]");
      expect(parsed.nested.deep.authorization).toBe("[Redacted]");
      expect(output).not.toContain("top-secret-password");
      expect(output).not.toContain("deep-jwt");
    });
  });

  describe("M9 — Cookie secure Consistency & O(N) PDF Active-Content Scanner", () => {
    test("getCookieBaseOptions delegates to isSecureCookie() and AUTH_COOKIE_OPTIONS sets path '/'", () => {
      const { getCookieBaseOptions } = require("../src/utils/authFlowHelpers");
      const { AUTH_COOKIE_OPTIONS } = require("../src/services/auth.service");

      expect(AUTH_COOKIE_OPTIONS.path).toBe("/");

      const prevVercel = process.env.VERCEL;
      try {
        process.env.VERCEL = "1";
        expect(getCookieBaseOptions().secure).toBe(true);
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
      }
    });

    test("checkPdf blocks active tokens beyond 2048-byte dictionary padding with O(N) performance", async () => {
      const { checkPdf } = require("../src/services/storage.service");

      const padding = "A".repeat(4096);
      const paddedJsPdf = Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Info (${padding}) /JavaScript 2 0 R >>\nendobj\n%%EOF`
      );
      const paddedHexJsPdf = Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Info (${padding}) /#4A#53 (app.alert(1)) >>\nendobj\n%%EOF`
      );
      const paddedOpenActionPdf = Buffer.from(
        `%PDF-1.4\n1 0 obj\n<< /Info (${padding}) /OpenAction 3 0 R >>\nendobj\n%%EOF`
      );

      expect(await checkPdf(paddedJsPdf)).toBe(false);
      expect(await checkPdf(paddedHexJsPdf)).toBe(false);
      expect(await checkPdf(paddedOpenActionPdf)).toBe(false);

      // ReDoS resilience: thousands of "<<" tokens should finish in well under 100ms
      const redosAttempt = Buffer.from(`%PDF-1.4\n${"<< ".repeat(5000)}%%EOF`);
      const t0 = Date.now();
      expect(await checkPdf(redosAttempt)).toBe(true);
      expect(Date.now() - t0).toBeLessThan(200);
    });

    test("checkPdf allows valid developer CVs with Node/JS text, URLs, and binary stream blocks", async () => {
      const { checkPdf } = require("../src/services/storage.service");

      const devCvPdf = Buffer.from(
        "%PDF-1.4\n" +
          "1 0 obj\n<< /Title (Senior Node/JS Developer CV) /URI (https://developer.mozilla.org/en-US/docs/Web/JavaScript) >>\nendobj\n" +
          "2 0 obj\n<< /Length 40 >>\nstream\nBT (Skills: Node/JS and /JavaScript inside stream) Tj ET\nendstream\nendobj\n" +
          "%%EOF"
      );
      expect(await checkPdf(devCvPdf)).toBe(true);
    });
  });

  describe("L1 — Post-Multer NoSQL Sanitization", () => {
    test("uploadCvMiddleware strips MongoDB operator keys from multipart req.body before controller", async () => {
      const { uploadCvMiddleware } = require("../src/middlewares/upload.middleware");
      const miniApp = express();
      let capturedBody = null;

      miniApp.post("/test-upload", uploadCvMiddleware, (req, res) => {
        capturedBody = req.body;
        res.status(200).json({ ok: true, body: req.body });
      });

      const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF");
      const res = await request(miniApp)
        .post("/test-upload")
        .set("Accept", "application/json")
        .field("coverLetter", "Hello world")
        .field("$where", "this.a == 1")
        .field("nested[$gt]", "0")
        .field("a.b", "polluted")
        .attach("cv", validPdf, { filename: "resume.pdf", contentType: "application/pdf" });

      expect(res.status).toBe(200);
      expect(capturedBody.coverLetter).toBe("Hello world");
      expect(capturedBody.$where).toBeUndefined();
      expect(capturedBody["a.b"]).toBeUndefined();
      expect(capturedBody.nested?.$gt).toBeUndefined();
    });
  });

  describe("L2 — Atomic issueOtp & Unique Compound Index", () => {
    test("Otp schema defines unique compound index on { email, userType, type }", () => {
      const Otp = require("../src/models/otp.model");
      const indexes = Otp.schema.indexes();
      const uniqueIdx = indexes.find(
        ([fields, opts]) =>
          fields.email === 1 &&
          fields.userType === 1 &&
          fields.type === 1 &&
          opts &&
          opts.unique === true
      );
      expect(uniqueIdx).toBeTruthy();
    });

    test("issueOtp uses atomic findOneAndUpdate upsert and retries once on E11000 race", async () => {
      const { Otp } = require("../src/models");
      const { issueOtp } = require("../src/services/otp.service");

      const dupErr = Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      const fakeRecord = { _id: "otp-1", email: "race@test.vn" };
      const spy = jest
        .spyOn(Otp, "findOneAndUpdate")
        .mockRejectedValueOnce(dupErr)
        .mockResolvedValueOnce(fakeRecord);

      const result = await issueOtp({
        email: "Race@Test.VN ",
        userType: "candidate",
        type: "register",
      });

      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenCalledWith(
        { email: "race@test.vn", userType: "candidate", type: "register" },
        expect.objectContaining({
          $set: expect.objectContaining({
            attempts: 0,
            isVerified: false,
            resetToken: null,
          }),
        }),
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      expect(result.otpCode).toMatch(/^\d{6}$/);
      expect(result.record).toBe(fakeRecord);
    });
  });

  describe("M8 (Bulk Cap) + L3 + L4 — Admin Controllers Hardening", () => {
    const makeRes = () => {
      const res = {
        statusCode: 200,
        status: jest.fn().mockImplementation(function status(code) {
          res.statusCode = code;
          return res;
        }),
        render: jest.fn(),
        redirect: jest.fn(),
      };
      return res;
    };

    const makeObjectIds = (count) =>
      Array.from({ length: count }, (_, i) => i.toString(16).padStart(24, "a"));

    test("adminEmployer.postBulkAction caps targetIds at 100 and guards non-string inputs", async () => {
      const { Employer } = require("../src/models");
      const adminEmployer = require("../src/controllers/admin/adminEmployer.controller");

      const updateSpy = jest.spyOn(Employer, "updateMany").mockResolvedValue({});
      const reqOver = {
        body: { action: "ban", ids: makeObjectIds(101), reason: ["array-not-string"] },
        admin: { _id: "admin1" },
        ip: "127.0.0.1",
        flash: jest.fn(),
        headers: {},
      };
      const resOver = makeRes();
      await adminEmployer.postBulkAction(reqOver, resOver);

      expect(updateSpy).not.toHaveBeenCalled();
      expect(reqOver.flash).toHaveBeenCalledWith("error", expect.stringContaining("100"));
      expect(resOver.redirect).toHaveBeenCalled();

      // Non-string companyName/email in postCreate should return 400 cleanly (no TypeError)
      const reqBadCreate = {
        body: { companyName: ["arr"], email: { $ne: null } },
        admin: { _id: "admin1" },
        flash: jest.fn(),
      };
      const resBadCreate = makeRes();
      await adminEmployer.postCreate(reqBadCreate, resBadCreate);
      expect(resBadCreate.status).toHaveBeenCalledWith(400);
    });

    test("adminCandidate.postBulkAction caps targetIds at 100, postUnban filters deletedAt: null, and guards non-string inputs", async () => {
      const { Candidate } = require("../src/models");
      const adminCandidate = require("../src/controllers/admin/adminCandidate.controller");

      const updateSpy = jest.spyOn(Candidate, "updateMany").mockResolvedValue({});
      const reqOver = {
        body: { action: "ban", ids: makeObjectIds(101) },
        admin: { _id: "admin1" },
        ip: "127.0.0.1",
        flash: jest.fn(),
        headers: {},
      };
      const resOver = makeRes();
      await adminCandidate.postBulkAction(reqOver, resOver);
      expect(updateSpy).not.toHaveBeenCalled();
      expect(reqOver.flash).toHaveBeenCalledWith("error", expect.stringContaining("100"));

      // postUnban must query with deletedAt: null
      const findOneSpy = jest.spyOn(Candidate, "findOne").mockResolvedValue(null);
      const reqUnban = {
        params: { id: "aaaaaaaaaaaaaaaaaaaaaaaa" },
        admin: { _id: "admin1" },
        flash: jest.fn(),
        headers: {},
      };
      const resUnban = makeRes();
      await adminCandidate.postUnban(reqUnban, resUnban);
      expect(findOneSpy).toHaveBeenCalledWith({
        _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
        deletedAt: null,
      });
      expect(reqUnban.flash).toHaveBeenCalledWith("error", expect.any(String));

      // Non-string fullName/email in postCreate should return 400 cleanly (no TypeError)
      const reqBadCreate = {
        body: { fullName: 12345, email: ["bad"] },
        admin: { _id: "admin1" },
        flash: jest.fn(),
      };
      const resBadCreate = makeRes();
      await adminCandidate.postCreate(reqBadCreate, resBadCreate);
      expect(resBadCreate.status).toHaveBeenCalledWith(400);
    });

    test("admin controllers generate >= 96-bit CSPRNG temp passwords with letters and digits", () => {
      const empSrc = fs.readFileSync(
        path.join(__dirname, "../src/controllers/admin/adminEmployer.controller.js"),
        "utf8"
      );
      const candSrc = fs.readFileSync(
        path.join(__dirname, "../src/controllers/admin/adminCandidate.controller.js"),
        "utf8"
      );
      expect(empSrc).not.toContain("randomBytes(4)");
      expect(candSrc).not.toContain("randomBytes(4)");
      expect(empSrc).toContain('crypto.randomBytes(12).toString("base64url")');
      expect(candSrc).toContain('crypto.randomBytes(12).toString("base64url")');
    });

    test("adminAuth.postChangePassword rejects passwords longer than 72 characters", async () => {
      const bcrypt = require("bcryptjs");
      const { Admin } = require("../src/models");
      const adminAuth = require("../src/controllers/admin/adminAuth.controller");

      const currentHash = await bcrypt.hash("OldPass123", 4);
      jest.spyOn(Admin, "findOne").mockReturnValue({
        select: jest.fn().mockResolvedValue({
          _id: "admin-1",
          email: "admin@test.vn",
          password: currentHash,
          tokenVersion: 1,
          save: jest.fn(),
        }),
      });

      const longPassword = `A1${"x".repeat(71)}`; // 73 chars
      const req = {
        admin: { _id: "admin-1" },
        body: {
          currentPassword: "OldPass123",
          newPassword: longPassword,
          confirmPassword: longPassword,
        },
        flash: jest.fn(),
      };
      const res = makeRes();

      await adminAuth.postChangePassword(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(req.flash).toHaveBeenCalledWith("error", expect.stringContaining("72"));
      expect(res.render).toHaveBeenCalledWith(
        "admin/change-password",
        expect.objectContaining({
          errors: expect.objectContaining({
            newPassword: expect.stringContaining("72"),
          }),
        })
      );
    });
  });

  describe("L5 — Google OAuth Fetch Timeout & CSPRNG Calendar UID", () => {
    test("googleAuthService passes AbortSignal timeout to both token and userinfo fetch calls", async () => {
      const env = require("../src/config/env");
      const origId = env.GOOGLE_CLIENT_ID;
      const origSecret = env.GOOGLE_CLIENT_SECRET;
      env.GOOGLE_CLIENT_ID = "test-client-id";
      env.GOOGLE_CLIENT_SECRET = "test-client-secret";

      const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: "tok", email: "a@b.com", sub: "123" }),
      });

      try {
        const googleAuth = require("../src/services/googleAuth.service");
        await googleAuth.exchangeCodeForTokens("auth-code", "https://example.com/cb");
        await googleAuth.fetchGoogleUserInfo("tok");

        expect(fetchSpy).toHaveBeenCalledTimes(2);
        const tokenOpts = fetchSpy.mock.calls[0][1];
        const infoOpts = fetchSpy.mock.calls[1][1];
        expect(tokenOpts.signal).toBeDefined();
        expect(infoOpts.signal).toBeDefined();
      } finally {
        env.GOOGLE_CLIENT_ID = origId;
        env.GOOGLE_CLIENT_SECRET = origSecret;
      }
    });

    test("generateIcsEvent uses crypto.randomUUID() instead of Math.random() for UID", () => {
      const { generateIcsEvent } = require("../src/utils/calendar");
      const ics = generateIcsEvent({
        title: "Technical Interview",
        startDate: "2026-12-10T09:00:00Z",
      });
      expect(ics).toMatch(
        /UID:interview-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@vn-itjobs\.com/i
      );

      const calSrc = fs.readFileSync(path.join(__dirname, "../src/utils/calendar.js"), "utf8");
      expect(calSrc).not.toContain("Math.random");
    });
  });
});

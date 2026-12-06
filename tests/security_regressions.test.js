// tests/security_regressions.test.js

describe("Security Regressions: Mail Fail-Closed & Employer AI Rate Limiting", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();
  });

  describe("mail.service.js fail-closed in production when SMTP is missing", () => {
    const loadProdMailService = () => {
      let mailService;
      let logger;
      jest.isolateModules(() => {
        jest.doMock("../src/config/env", () => ({
          NODE_ENV: "production",
          SMTP_HOST: "smtp.gmail.com",
          SMTP_PORT: 587,
          SMTP_USER: "",
          SMTP_PASS: "",
          SMTP_FROM: "VN.ITJobs <noreply@vnitjobs.vn>",
        }));
        logger = require("../src/utils/logger");
        mailService = require("../src/services/mail.service");
      });
      return { mailService, logger };
    };

    test("sendOtpEmail throws and never logs plaintext OTP in production", async () => {
      const { mailService, logger } = loadProdMailService();
      const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
      const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
      const secretOtp = "849201";

      await expect(mailService.sendOtpEmail("user@example.com", secretOtp)).rejects.toThrow();

      const allLogs = JSON.stringify([...infoSpy.mock.calls, ...warnSpy.mock.calls]);
      expect(allLogs).not.toContain(secretOtp);
    });

    test("sendRegistrationOtpEmail throws and never logs plaintext activation code in production", async () => {
      const { mailService, logger } = loadProdMailService();
      const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
      const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
      const secretCode = "731946";

      await expect(mailService.sendRegistrationOtpEmail("user@example.com", secretCode)).rejects.toThrow();

      const allLogs = JSON.stringify([...infoSpy.mock.calls, ...warnSpy.mock.calls]);
      expect(allLogs).not.toContain(secretCode);
    });

    test("sendAdmin2faOtpEmail throws and never logs plaintext 2FA code in production", async () => {
      const { mailService, logger } = loadProdMailService();
      const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});
      const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
      const secret2fa = "592837";

      await expect(mailService.sendAdmin2faOtpEmail("admin@example.com", secret2fa)).rejects.toThrow();

      const allLogs = JSON.stringify([...infoSpy.mock.calls, ...warnSpy.mock.calls]);
      expect(allLogs).not.toContain(secret2fa);
    });

    test("keeps simulation behavior when NODE_ENV is not production", async () => {
      let mailService;
      let logger;
      jest.isolateModules(() => {
        jest.doMock("../src/config/env", () => ({
          NODE_ENV: "test",
          SMTP_HOST: "smtp.gmail.com",
          SMTP_PORT: 587,
          SMTP_USER: "",
          SMTP_PASS: "",
          SMTP_FROM: "VN.ITJobs <noreply@vnitjobs.vn>",
        }));
        logger = require("../src/utils/logger");
        mailService = require("../src/services/mail.service");
      });
      const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => {});

      const res = await mailService.sendOtpEmail("dev@example.com", "123456");
      expect(res).toEqual({ success: true, simulated: true });
      expect(infoSpy).toHaveBeenCalled();
    });
  });

  describe("employer.route.js AI draft endpoints rate limiting", () => {
    test("aiRateLimiter is wired to POST /cvs/:id/ai-draft-invite and POST /cvs/:id/ai-draft-rejection", () => {
      const employerRouter = require("../src/routes/employer.route");
      const { aiRateLimiter } = require("../src/middlewares/rateLimit.middleware");

      const findPostRouteHandlers = (routePath) => {
        const layer = employerRouter.stack.find(
          (l) => l.route && l.route.path === routePath && l.route.methods && l.route.methods.post
        );
        return layer ? layer.route.stack.map((s) => s.handle) : [];
      };

      const inviteHandlers = findPostRouteHandlers("/cvs/:id/ai-draft-invite");
      const rejectHandlers = findPostRouteHandlers("/cvs/:id/ai-draft-rejection");

      expect(inviteHandlers.length).toBeGreaterThan(0);
      expect(rejectHandlers.length).toBeGreaterThan(0);
      expect(inviteHandlers).toContain(aiRateLimiter);
      expect(rejectHandlers).toContain(aiRateLimiter);
    });
  });
});

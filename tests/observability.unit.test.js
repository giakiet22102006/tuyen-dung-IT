const { Writable } = require("stream");
const request = require("supertest");
const app = require("../src/app");
const loggerModule = require("../src/utils/logger");
const { logger, createLogger, REDACT_PATHS } = loggerModule;
const {
  resolveRequestId,
  REQUEST_ID_REGEX,
} = require("../src/middlewares/requestContext.middleware");
const sentryModule = require("../src/utils/sentry");

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("Observability: Request Context & X-Request-Id", () => {
  test("generates a UUID v4 when X-Request-Id header is missing", async () => {
    const res = await request(app).get("/healthz");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toMatch(UUID_V4_REGEX);
  });

  test("safely propagates a valid incoming X-Request-Id header", async () => {
    const validId = "trace_req-1234.abcd-5678";
    expect(REQUEST_ID_REGEX.test(validId)).toBe(true);

    const res = await request(app)
      .get("/healthz")
      .set("X-Request-Id", validId);

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe(validId);
  });

  test("rejects malicious or malformed X-Request-Id headers and generates a fresh UUID", () => {
    const maliciousInputs = [
      "valid1234\r\nX-Injected: evil",
      "valid1234\nSet-Cookie: pwned=1",
      "a".repeat(65),
      "short77",
      "bad id with spaces",
      "<script>alert(1)</script>",
      "../../etc/passwd",
      ["array-header-value"],
      undefined,
      null,
    ];

    for (const input of maliciousInputs) {
      const resolved = resolveRequestId(input);
      expect(resolved).toMatch(UUID_V4_REGEX);
      expect(resolved).not.toBe(input);
    }
  });

  test("replaces oversized or invalid X-Request-Id on HTTP requests", async () => {
    const oversized = "x".repeat(80);
    const resOversized = await request(app)
      .get("/healthz")
      .set("X-Request-Id", oversized);

    expect(resOversized.status).toBe(200);
    expect(resOversized.headers["x-request-id"]).toMatch(UUID_V4_REGEX);
    expect(resOversized.headers["x-request-id"]).not.toBe(oversized);

    const invalidChars = "bad$req!id#with@chars";
    const resInvalid = await request(app)
      .get("/healthz")
      .set("X-Request-Id", invalidChars);

    expect(resInvalid.status).toBe(200);
    expect(resInvalid.headers["x-request-id"]).toMatch(UUID_V4_REGEX);
    expect(resInvalid.headers["x-request-id"]).not.toBe(invalidChars);
  });
});

describe("Observability: Pino Logger & Redaction", () => {
  test("exports logger both as default and named property and defaults to silent in test env", () => {
    expect(loggerModule).toBe(logger);
    expect(loggerModule.logger).toBe(logger);
    expect(logger.level).toBe("silent");
  });

  test("configures required sensitive redaction paths", () => {
    expect(REDACT_PATHS).toEqual(
      expect.arrayContaining([
        "req.headers.authorization",
        "req.headers.cookie",
        "res.headers['set-cookie']",
        "*.password",
        "*.token",
        "*.secret",
      ])
    );
  });

  test("redacts sensitive headers and nested credential fields in serialized JSON output", () => {
    const chunks = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString("utf8"));
        callback();
      },
    });

    const testLogger = createLogger({ level: "info" }, destination);
    testLogger.info(
      {
        req: {
          headers: {
            authorization: "Bearer super-secret-jwt",
            cookie: "session=top-secret-cookie",
          },
        },
        res: {
          headers: {
            "set-cookie": "sid=very-secret-sid",
          },
        },
        user: {
          email: "dev@vnitjobs.vn",
          password: "plain-password-123",
          token: "refresh-token-xyz",
          secret: "totp-secret-999",
        },
      },
      "Sensitive payload test"
    );

    const rawOutput = chunks.join("");
    expect(rawOutput).not.toContain("super-secret-jwt");
    expect(rawOutput).not.toContain("top-secret-cookie");
    expect(rawOutput).not.toContain("very-secret-sid");
    expect(rawOutput).not.toContain("plain-password-123");
    expect(rawOutput).not.toContain("refresh-token-xyz");
    expect(rawOutput).not.toContain("totp-secret-999");

    const parsed = JSON.parse(rawOutput.trim());
    expect(parsed.req.headers.authorization).toBe("[Redacted]");
    expect(parsed.req.headers.cookie).toBe("[Redacted]");
    expect(parsed.res.headers["set-cookie"]).toBe("[Redacted]");
    expect(parsed.user.password).toBe("[Redacted]");
    expect(parsed.user.token).toBe("[Redacted]");
    expect(parsed.user.secret).toBe("[Redacted]");
    expect(parsed.user.email).toBe("dev@vnitjobs.vn");
  });
});

describe("Observability: Sentry Wrapper", () => {
  test("acts as a safe no-op in test environment or when SENTRY_DSN is unset", () => {
    expect(sentryModule.initSentry()).toBe(false);
    expect(sentryModule.isSentryEnabled()).toBe(false);
    expect(
      sentryModule.captureException(new Error("test no-op error"), {
        reqId: "req-12345678",
        path: "/api/test",
      })
    ).toBeNull();
  });

  test("initializes @sentry/node and captures exceptions when configured in non-test env", () => {
    jest.isolateModules(() => {
      const setTag = jest.fn();
      const setExtras = jest.fn();
      const mockInit = jest.fn();
      const mockCaptureException = jest.fn().mockReturnValue("event-id-123");
      const mockWithScope = jest.fn((cb) => cb({ setTag, setExtras }));

      jest.doMock("@sentry/node", () => ({
        init: mockInit,
        captureException: mockCaptureException,
        withScope: mockWithScope,
      }));
      jest.doMock("../src/config/env", () => ({
        NODE_ENV: "production",
        SENTRY_DSN: "https://public@sentry.example.com/1",
        LOG_LEVEL: "silent",
      }));

      const isolatedSentry = require("../src/utils/sentry");
      expect(isolatedSentry.isSentryEnabled()).toBe(false);
      expect(isolatedSentry.initSentry()).toBe(true);
      expect(isolatedSentry.isSentryEnabled()).toBe(true);
      // Calling initSentry again should be idempotent
      expect(isolatedSentry.initSentry()).toBe(true);
      expect(mockInit).toHaveBeenCalledTimes(1);
      expect(mockInit).toHaveBeenCalledWith(
        expect.objectContaining({
          dsn: "https://public@sentry.example.com/1",
          environment: "production",
        })
      );

      const err = new Error("Boom production error");
      const eventId = isolatedSentry.captureException(err, {
        reqId: "req-prod-9999",
        path: "/api/jobs",
      });

      expect(eventId).toBe("event-id-123");
      expect(mockWithScope).toHaveBeenCalledTimes(1);
      expect(setTag).toHaveBeenCalledWith("reqId", "req-prod-9999");
      expect(setTag).toHaveBeenCalledWith("path", "/api/jobs");
      expect(setExtras).toHaveBeenCalledWith({
        reqId: "req-prod-9999",
        path: "/api/jobs",
      });
      expect(mockCaptureException).toHaveBeenCalledWith(err);
    });
  });
});

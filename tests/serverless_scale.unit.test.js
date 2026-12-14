// tests/serverless_scale.unit.test.js
const express = require("express");
const request = require("supertest");

const env = require("../src/config/env");
const logger = require("../src/utils/logger");
const UpstashRateLimitStore = require("../src/utils/upstashRateLimitStore");
const { createRateLimiters } = require("../src/middlewares/rateLimit.middleware");
const { Job, JobAlert, Employer } = require("../src/models");
const mailService = require("../src/services/mail.service");
const jobAlertService = require("../src/services/jobAlert.service");
const clientRoutes = require("../src/routes/client.route");

describe("Serverless Scale: Upstash Rate Limit Store, Optimized Job Alerts & Cron Endpoint", () => {
  const originalFetch = global.fetch;
  const originalUpstashUrl = env.UPSTASH_REDIS_REST_URL;
  const originalUpstashToken = env.UPSTASH_REDIS_REST_TOKEN;
  const originalKvUrl = env.KV_REST_API_URL;
  const originalKvToken = env.KV_REST_API_TOKEN;
  const originalCronSecret = env.CRON_SECRET;

  afterEach(() => {
    global.fetch = originalFetch;
    env.UPSTASH_REDIS_REST_URL = originalUpstashUrl;
    env.UPSTASH_REDIS_REST_TOKEN = originalUpstashToken;
    env.KV_REST_API_URL = originalKvUrl;
    env.KV_REST_API_TOKEN = originalKvToken;
    env.CRON_SECRET = originalCronSecret;
    jest.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // 1. UpstashRateLimitStore
  // ---------------------------------------------------------------------------
  describe("UpstashRateLimitStore", () => {
    test("increment on first hit pipelines INCR + PEXPIRE NX + PTTL in a single atomic HTTP call", async () => {
      const fetchMock = jest.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => [{ result: 1 }, { result: 1 }, { result: 60000 }],
      });
      global.fetch = fetchMock;

      const store = new UpstashRateLimitStore({
        url: "https://test-upstash.upstash.io/",
        token: "secret-token",
        prefix: "rl:api:",
      });
      store.init({ windowMs: 60000 });

      const before = Date.now();
      const result = await store.increment("127.0.0.1");

      expect(result.totalHits).toBe(1);
      expect(result.resetTime).toBeInstanceOf(Date);
      expect(result.resetTime.getTime()).toBeGreaterThanOrEqual(before + 59000);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        "https://test-upstash.upstash.io/pipeline",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer secret-token",
            "Content-Type": "application/json",
          }),
          body: JSON.stringify([
            ["INCR", "rl:api:127.0.0.1"],
            ["PEXPIRE", "rl:api:127.0.0.1", 60000, "NX"],
            ["PTTL", "rl:api:127.0.0.1"],
          ]),
        })
      );
    });

    test("increment on subsequent hit with valid PTTL completes in a single pipeline", async () => {
      const fetchMock = jest.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => [{ result: 5 }, { result: 0 }, { result: 42000 }],
      });
      global.fetch = fetchMock;

      const store = new UpstashRateLimitStore({
        url: "https://test-upstash.upstash.io",
        token: "secret-token",
        prefix: "rl:login:",
      });
      store.init({ windowMs: 900000 });

      const before = Date.now();
      const result = await store.increment("user-key");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(result.totalHits).toBe(5);
      expect(result.resetTime.getTime()).toBeGreaterThanOrEqual(before + 41000);
      expect(result.resetTime.getTime()).toBeLessThanOrEqual(before + 45000);
    });

    test("increment repairs missing TTL when pttl < 0 on a pre-existing orphaned key", async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ result: 7 }, { result: 0 }, { result: -1 }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ result: 1 }],
        });
      global.fetch = fetchMock;

      const store = new UpstashRateLimitStore({
        url: "https://test-upstash.upstash.io",
        token: "secret-token",
        prefix: "rl:otp:",
      });
      store.init({ windowMs: 30000 });

      const result = await store.increment("otp-key");
      expect(result.totalHits).toBe(7);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "https://test-upstash.upstash.io/pipeline",
        expect.objectContaining({
          body: JSON.stringify([["PEXPIRE", "rl:otp:otp-key", 30000]]),
        })
      );
    });

    test("increment fails open gracefully on network error or non-2xx response", async () => {
      const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
      global.fetch = jest.fn().mockRejectedValueOnce(new Error("ECONNREFUSED"));

      const store = new UpstashRateLimitStore({
        url: "https://test-upstash.upstash.io",
        token: "secret-token",
        prefix: "rl:api:",
      });
      store.init({ windowMs: 60000 });

      const res1 = await store.increment("client-1");
      expect(res1.totalHits).toBe(1);
      expect(res1.resetTime).toBeInstanceOf(Date);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({ prefix: "rl:api:" }),
        expect.stringContaining("Fail-open")
      );

      global.fetch = jest.fn().mockResolvedValueOnce({
        ok: false,
        status: 503,
      });
      const res2 = await store.increment("client-2");
      expect(res2.totalHits).toBe(1);
      expect(res2.resetTime).toBeInstanceOf(Date);
    });

    test("decrement and resetKey issue DECR and DEL pipelines and swallow errors", async () => {
      const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 0 }] })
        .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }] })
        .mockRejectedValueOnce(new Error("timeout"));
      global.fetch = fetchMock;

      const store = new UpstashRateLimitStore({
        url: "https://test-upstash.upstash.io",
        token: "secret-token",
        prefix: "rl:test:",
      });

      await store.decrement("k1");
      await store.resetKey("k1");
      await expect(store.resetKey("k2")).resolves.toBeUndefined();

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        "https://test-upstash.upstash.io/pipeline",
        expect.objectContaining({ body: JSON.stringify([["DECR", "rl:test:k1"]]) })
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "https://test-upstash.upstash.io/pipeline",
        expect.objectContaining({ body: JSON.stringify([["DEL", "rl:test:k1"]]) })
      );
      expect(warnSpy).toHaveBeenCalled();
    });

    test("createRateLimiters attaches Upstash store when configured and !isTest", async () => {
      env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.upstash.io";
      env.UPSTASH_REDIS_REST_TOKEN = "mock-token";

      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }, { result: 1 }, { result: 60000 }] });
      global.fetch = fetchMock;

      const { apiRateLimiter } = createRateLimiters({
        enforceLimits: true,
        maxOverrides: { apiPerIp: 5 },
      });

      const miniApp = express();
      miniApp.get("/ping", apiRateLimiter, (_req, res) => res.json({ ok: true }));

      const res = await request(miniApp).get("/ping");
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalled();
      expect(fetchMock.mock.calls[0][0]).toBe("https://mock-upstash.upstash.io/pipeline");
      expect(fetchMock.mock.calls[0][1].body).toContain("rl:api:");
    });

    test("createRateLimiters supports Vercel Marketplace KV_REST_API_URL/TOKEN fallback", async () => {
      env.UPSTASH_REDIS_REST_URL = undefined;
      env.UPSTASH_REDIS_REST_TOKEN = undefined;
      env.KV_REST_API_URL = "https://vercel-kv-upstash.upstash.io";
      env.KV_REST_API_TOKEN = "kv-mock-token";

      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => [{ result: 1 }, { result: 1 }, { result: 60000 }] });
      global.fetch = fetchMock;

      const { apiRateLimiter } = createRateLimiters({
        enforceLimits: true,
        maxOverrides: { apiPerIp: 5 },
      });

      const miniApp = express();
      miniApp.get("/ping-kv", apiRateLimiter, (_req, res) => res.json({ ok: true }));

      const res = await request(miniApp).get("/ping-kv");
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalled();
      expect(fetchMock.mock.calls[0][0]).toBe("https://vercel-kv-upstash.upstash.io/pipeline");
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer kv-mock-token");
    });
  });

  // ---------------------------------------------------------------------------
  // 2. JobAlert model index & MongoDB-filtered notifyMatchingSubscribers
  // ---------------------------------------------------------------------------
  describe("JobAlert Model & notifyMatchingSubscribers Optimization", () => {
    test("JobAlert schema declares compound index { isActive, frequency, city, position, lastSentAt }", () => {
      const indexes = JobAlert.schema.indexes();
      const hasCompoundIndex = indexes.some(([fields]) => {
        const keys = Object.keys(fields);
        return (
          keys.length === 5 &&
          fields.isActive === 1 &&
          fields.frequency === 1 &&
          fields.city === 1 &&
          fields.position === 1 &&
          fields.lastSentAt === 1
        );
      });
      expect(hasCompoundIndex).toBe(true);
    });

    test("notifyMatchingSubscribers pushes isActive, city, position filters into MongoDB query", async () => {
      const mockAlerts = [
        {
          _id: "alert-1",
          email: "node-dev@test.com",
          keyword: "NodeJS",
          city: "ho-chi-minh",
          position: "senior",
          frequency: "instant",
          isActive: true,
          lastSentAt: null,
        },
        {
          _id: "alert-2",
          email: "python-dev@test.com",
          keyword: "Python",
          city: "",
          position: "",
          frequency: "instant",
          isActive: true,
          lastSentAt: null,
        },
        {
          _id: "alert-3",
          email: "cooldown-dev@test.com",
          keyword: "NodeJS",
          city: "",
          position: "",
          frequency: "daily",
          isActive: true,
          lastSentAt: new Date(), // inside 24h cooldown -> should skip
        },
      ];

      const findSpy = jest.spyOn(JobAlert, "find").mockReturnValue({
        limit: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(mockAlerts),
        }),
      });
      const bulkWriteSpy = jest.spyOn(JobAlert, "bulkWrite").mockResolvedValue({ modifiedCount: 1 });
      const sendSpy = jest.spyOn(mailService, "sendJobAlertEmail").mockResolvedValue({ success: true });
      jest.spyOn(Employer, "findById").mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ companyName: "TechCorp" }),
        }),
      });

      const job = {
        title: "Senior NodeJS Backend Engineer",
        slug: "senior-nodejs-backend-engineer",
        city: "ho-chi-minh",
        position: "senior",
        skills: [{ name: "NodeJS", slug: "nodejs" }],
        employerId: "emp-1",
      };

      await jobAlertService.notifyMatchingSubscribers(job);

      expect(findSpy).toHaveBeenCalledWith({
        isActive: true,
        frequency: "instant",
        city: { $in: ["", "ho-chi-minh"] },
        position: { $in: ["", "senior"] },
      });
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          toEmail: "node-dev@test.com",
          companyName: "TechCorp",
        })
      );
      expect(bulkWriteSpy).toHaveBeenCalledTimes(1);
      expect(bulkWriteSpy.mock.calls[0][0]).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. runScheduledJobAlerts (daily / weekly)
  // ---------------------------------------------------------------------------
  describe("runScheduledJobAlerts", () => {
    test("fetches recent approved jobs, filters eligible alerts, bounds to 50 emails, and bulk-updates lastSentAt", async () => {
      const recentJobs = [
        {
          _id: "job-1",
          title: "Senior ReactJS Engineer",
          slug: "senior-reactjs-engineer",
          city: "ha-noi",
          position: "senior",
          skills: [{ name: "ReactJS", slug: "reactjs" }],
          employerId: { companyName: "FPT Software" },
        },
      ];

      // Create 55 matching alerts + 1 non-matching alert to test the 50-email bound
      const eligibleAlerts = Array.from({ length: 55 }, (_, i) => ({
        _id: `alert-${i + 1}`,
        email: `dev${i + 1}@test.com`,
        keyword: "React",
        city: "ha-noi",
        position: "senior",
        frequency: "daily",
        isActive: true,
        lastSentAt: null,
      }));
      eligibleAlerts.push({
        _id: "alert-nomatch",
        email: "rust@test.com",
        keyword: "Rust",
        city: "da-nang",
        position: "junior",
        frequency: "daily",
        isActive: true,
        lastSentAt: null,
      });

      const jobFindSpy = jest.spyOn(Job, "find").mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue(recentJobs),
            }),
          }),
        }),
      });

      const alertFindSpy = jest.spyOn(JobAlert, "find").mockReturnValue({
        limit: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(eligibleAlerts),
        }),
      });

      const bulkWriteSpy = jest.spyOn(JobAlert, "bulkWrite").mockResolvedValue({ modifiedCount: 50 });
      const sendSpy = jest.spyOn(mailService, "sendJobAlertDigestEmail").mockResolvedValue({ success: true });

      const summary = await jobAlertService.runScheduledJobAlerts("daily");

      expect(jobFindSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          employerActive: true,
          moderation: "visible",
          deletedAt: null,
          createdAt: expect.objectContaining({ $gte: expect.any(Date) }),
        })
      );

      expect(alertFindSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: true,
          frequency: "daily",
          $or: [{ lastSentAt: null }, { lastSentAt: { $lte: expect.any(Date) } }],
        })
      );

      expect(summary).toEqual({
        frequency: "daily",
        matchedAlerts: 55,
        emailsSent: 50,
      });
      expect(sendSpy).toHaveBeenCalledTimes(50);
      expect(bulkWriteSpy).toHaveBeenCalledTimes(1);
      expect(bulkWriteSpy.mock.calls[0][0]).toHaveLength(50);
    });

    test("returns zeroes early when no recent approved jobs exist", async () => {
      jest.spyOn(Job, "find").mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([]),
            }),
          }),
        }),
      });
      const alertFindSpy = jest.spyOn(JobAlert, "find");

      const summary = await jobAlertService.runScheduledJobAlerts("weekly");
      expect(summary).toEqual({
        frequency: "weekly",
        matchedAlerts: 0,
        emailsSent: 0,
      });
      expect(alertFindSpy).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // 4. /api/cron/job-alerts HTTP Auth & Execution
  // ---------------------------------------------------------------------------
  describe("GET & POST /api/cron/job-alerts", () => {
    function buildCronApp() {
      const app = express();
      app.use(express.json());
      app.use("/", clientRoutes);
      return app;
    }

    test("returns 503 when CRON_SECRET is not configured", async () => {
      env.CRON_SECRET = "";
      const app = buildCronApp();

      const res = await request(app).get("/api/cron/job-alerts");
      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
    });

    test("returns 401 when Authorization header is missing or mismatched", async () => {
      env.CRON_SECRET = "super-secret-cron-token-12345";
      const app = buildCronApp();

      const missingRes = await request(app).get("/api/cron/job-alerts");
      expect(missingRes.status).toBe(401);

      const wrongRes = await request(app)
        .get("/api/cron/job-alerts")
        .set("Authorization", "Bearer wrong-token");
      expect(wrongRes.status).toBe(401);

      const badPrefixRes = await request(app)
        .post("/api/cron/job-alerts")
        .set("Authorization", "Basic super-secret-cron-token-12345");
      expect(badPrefixRes.status).toBe(401);
    });

    test("returns 400 when frequency query param is invalid", async () => {
      env.CRON_SECRET = "super-secret-cron-token-12345";
      const app = buildCronApp();

      const res = await request(app)
        .get("/api/cron/job-alerts?frequency=hourly")
        .set("Authorization", "Bearer super-secret-cron-token-12345");
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    test("returns 200 and execution summary on valid GET (default daily) and POST (weekly)", async () => {
      env.CRON_SECRET = "super-secret-cron-token-12345";
      const runSpy = jest
        .spyOn(jobAlertService, "runScheduledJobAlerts")
        .mockResolvedValueOnce({ frequency: "daily", matchedAlerts: 4, emailsSent: 4 })
        .mockResolvedValueOnce({ frequency: "weekly", matchedAlerts: 12, emailsSent: 10 });

      const app = buildCronApp();

      const getRes = await request(app)
        .get("/api/cron/job-alerts")
        .set("Authorization", "Bearer super-secret-cron-token-12345");

      expect(getRes.status).toBe(200);
      expect(getRes.body).toEqual({
        success: true,
        frequency: "daily",
        matchedAlerts: 4,
        emailsSent: 4,
      });

      const postRes = await request(app)
        .post("/api/cron/job-alerts?frequency=weekly")
        .set("Authorization", "Bearer super-secret-cron-token-12345");

      expect(postRes.status).toBe(200);
      expect(postRes.body).toEqual({
        success: true,
        frequency: "weekly",
        matchedAlerts: 12,
        emailsSent: 10,
      });

      expect(runSpy).toHaveBeenCalledWith("daily");
      expect(runSpy).toHaveBeenCalledWith("weekly");
    });
  });
});

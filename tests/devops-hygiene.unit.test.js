const pkg = require("../package.json");
const env = require("../src/config/env");
const cli = require("../bin/cli");
const { createSeedArticles } = require("../src/data/seedArticles");

describe("DevOps & Hygiene Guardrails", () => {
  describe("src/config/env.js — STORAGE_DRIVER=cloudinary validation", () => {
    const baseValidEnv = {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/vn_itjobs_test",
      COOKIE_SECRET: "a".repeat(32),
      JWT_SECRET: "b".repeat(32),
      ADMIN_JWT_SECRET: "c".repeat(32),
    };

    test("passes when STORAGE_DRIVER defaults to local without Cloudinary keys", () => {
      const res = env.validateEnv(baseValidEnv);
      expect(res.success).toBe(true);
      expect(res.data.STORAGE_DRIVER).toBe("local");
    });

    test("fails when STORAGE_DRIVER=cloudinary and Cloudinary credentials are missing", () => {
      const res = env.validateEnv({
        ...baseValidEnv,
        STORAGE_DRIVER: "cloudinary",
        CLOUDINARY_CLOUD_NAME: "my-cloud",
        CLOUDINARY_API_KEY: "",
      });
      expect(res.success).toBe(false);
      const paths = res.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("CLOUDINARY_API_KEY");
      expect(paths).toContain("CLOUDINARY_API_SECRET");
      expect(paths).not.toContain("CLOUDINARY_CLOUD_NAME");
    });

    test("passes when STORAGE_DRIVER=cloudinary and all 3 Cloudinary credentials are provided", () => {
      const res = env.validateEnv({
        ...baseValidEnv,
        STORAGE_DRIVER: "cloudinary",
        CLOUDINARY_CLOUD_NAME: "my-cloud",
        CLOUDINARY_API_KEY: "1234567890",
        CLOUDINARY_API_SECRET: "super-secret-key",
      });
      expect(res.success).toBe(true);
    });
  });

  describe("bin/cli.js — version sync, help flags, and shared MCP helper", () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    test("reads VERSION dynamically from package.json and documents --salary in printHelp()", () => {
      expect(cli.VERSION).toBe(pkg.version);
      const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
      cli.printHelp();
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy.mock.calls[0][0]).toContain("--salary");
      expect(logSpy.mock.calls[0][0]).toContain(`v${pkg.version}`);
    });

    test("callMcpTool posts JSON-RPC tools/call and parses text content", async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          jsonrpc: "2.0",
          id: 1,
          result: { content: [{ type: "text", text: JSON.stringify({ jobs: [{ title: "NodeJS Dev" }] }) }] },
        }),
      });

      const { resultObj } = await cli.callMcpTool("search_jobs", { keyword: "NodeJS", limit: 5 });
      expect(resultObj).toEqual({ jobs: [{ title: "NodeJS Dev" }] });
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [, fetchOpts] = global.fetch.mock.calls[0];
      expect(fetchOpts.method).toBe("POST");
      const parsedBody = JSON.parse(fetchOpts.body);
      expect(parsedBody.method).toBe("tools/call");
      expect(parsedBody.params).toEqual({
        name: "search_jobs",
        arguments: { keyword: "NodeJS", limit: 5 },
      });
    });
  });

  describe("src/data/seedArticles.js — createSeedArticles output contract", () => {
    test("returns 7 articles with exact staggered timestamps and no internal offsetMinutes key", () => {
      const fixedNow = Date.UTC(2026, 5, 1, 12, 0, 0);
      const articles = createSeedArticles(fixedNow);

      expect(articles).toHaveLength(7);
      const expectedOffsets = [0, 30, 60, 90, 120, 150, 180];
      articles.forEach((article, idx) => {
        expect(article).not.toHaveProperty("offsetMinutes");
        expect(article.publishedAt).toBeInstanceOf(Date);
        expect(article.publishedAt.getTime()).toBe(fixedNow - expectedOffsets[idx] * 60 * 1000);
        expect(typeof article.title).toBe("string");
        expect(typeof article.slug).toBe("string");
        expect(typeof article.content).toBe("string");
      });
      expect(articles[3].isGated).toBe(true);
      expect(articles[5].isGated).toBe(true);
      expect(articles[6].isOriginal).toBe(false);
      expect(articles[6].sourceName).toBe("Martin Fowler & Medium");
    });
  });
});

// tests/invariants-core.unit.test.js
const {
  CITIES,
  VALID_CITY_SLUGS,
  VN_OFFSET_MS,
  NOTICE_PERIOD_LABELS,
  JOB_MODERATION,
} = require("../src/config/constants");
const {
  wantsJson,
  boundString,
  cleanPlainText,
  stripTrailingSlash,
} = require("../src/utils/httpHelpers");
const {
  buildPublicViewableJobFilter,
  buildPublicActiveJobFilter,
  isJobPubliclyAvailable,
} = require("../src/services/job/jobSearch.helper");
const { extractArticleThumbnailKey } = require("../src/services/blog.service");
const {
  createHybridRateLimitHandler,
  jobAlertLimitHandler,
} = require("../src/middlewares/rateLimit.middleware");
const formatJobDescription = require("../src/utils/formatJobDescription");
const { damerauLevenshtein } = require("../src/services/fuzzySearch.service");

describe("invariants-core: Job Visibility SSOT", () => {
  test("buildPublicViewableJobFilter includes visibility flags without deadline clause", () => {
    const filter = buildPublicViewableJobFilter();
    expect(filter).toEqual({
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      deletedAt: null,
      isDraft: { $ne: true },
    });
    expect(filter.$and).toBeUndefined();
  });

  test("buildPublicActiveJobFilter composes viewable filter with non-expired deadline", () => {
    const now = new Date("2026-06-01T00:00:00.000Z");
    const filter = buildPublicActiveJobFilter(now);
    expect(filter.employerActive).toBe(true);
    expect(filter.moderation).toBe(JOB_MODERATION.VISIBLE);
    expect(filter.deletedAt).toBeNull();
    expect(filter.isDraft).toEqual({ $ne: true });
    expect(filter.$and).toEqual([
      {
        $or: [
          { deadline: null },
          { deadline: { $exists: false } },
          { deadline: { $gte: now } },
        ],
      },
    ]);
  });

  test("isJobPubliclyAvailable matches active filter semantics", () => {
    const now = new Date("2026-06-01T00:00:00.000Z");
    const base = {
      employerActive: true,
      moderation: JOB_MODERATION.VISIBLE,
      deletedAt: null,
      isDraft: false,
      deadline: new Date("2026-06-10T00:00:00.000Z"),
    };
    expect(isJobPubliclyAvailable(base, now)).toBe(true);
    expect(isJobPubliclyAvailable({ ...base, deadline: null }, now)).toBe(true);
    expect(isJobPubliclyAvailable({ ...base, deadline: new Date("2026-05-01T00:00:00.000Z") }, now)).toBe(false);
    expect(isJobPubliclyAvailable({ ...base, isDraft: true }, now)).toBe(false);
    expect(isJobPubliclyAvailable({ ...base, employerActive: false }, now)).toBe(false);
    expect(isJobPubliclyAvailable({ ...base, moderation: JOB_MODERATION.HIDDEN }, now)).toBe(false);
    expect(isJobPubliclyAvailable({ ...base, deletedAt: new Date() }, now)).toBe(false);
    expect(isJobPubliclyAvailable(null, now)).toBe(false);
  });
});

describe("invariants-core: shared constants & httpHelpers", () => {
  test("constants expose VALID_CITY_SLUGS, VN_OFFSET_MS, NOTICE_PERIOD_LABELS", () => {
    expect(VALID_CITY_SLUGS instanceof Set).toBe(true);
    expect(VALID_CITY_SLUGS.size).toBe(CITIES.length);
    expect(VALID_CITY_SLUGS.has("ha-noi")).toBe(true);
    expect(VN_OFFSET_MS).toBe(7 * 60 * 60 * 1000);
    expect(NOTICE_PERIOD_LABELS.immediate).toBeTruthy();
    expect(NOTICE_PERIOD_LABELS["2_weeks"]).toBeTruthy();
  });

  test("wantsJson detects xhr, Accept header, and Content-Type application/json", () => {
    expect(wantsJson(null)).toBe(false);
    expect(wantsJson({ xhr: true })).toBe(true);
    expect(wantsJson({ headers: { accept: "application/json, text/plain" } })).toBe(true);
    expect(wantsJson({ is: (type) => type === "application/json" })).toBe(true);
    expect(wantsJson({ headers: { accept: "text/html" }, is: () => false })).toBe(false);
  });

  test("boundString, cleanPlainText, stripTrailingSlash sanitize safely", () => {
    expect(boundString("  hello world  ", 5)).toBe("hello");
    expect(boundString(123, 5)).toBe("");
    expect(cleanPlainText("<script>alert(1)</script><b>Xin chào</b> &amp; cảm ơn")).toBe("Xin chào & cảm ơn");
    expect(stripTrailingSlash("https://vn.itjobs.vn///")).toBe("https://vn.itjobs.vn");
  });
});

describe("invariants-core: upload error message safety", () => {
  afterEach(() => {
    jest.resetModules();
  });

  test("masks unexpected internal errors in production while keeping Multer & client-safe messages", () => {
    jest.isolateModules(() => {
      jest.doMock("../src/config/env", () => ({
        NODE_ENV: "production",
      }));
      const isolatedMulter = require("multer");
      const { formatUploadErrorMessage } = require("../src/middlewares/upload.middleware");

      const sizeErr = new isolatedMulter.MulterError("LIMIT_FILE_SIZE");
      expect(formatUploadErrorMessage(sizeErr, 4)).toContain("4MB");

      const safeErr = new Error("Định dạng ảnh không hợp lệ.");
      safeErr.code = "INVALID_FILE_TYPE";
      expect(formatUploadErrorMessage(safeErr, 4)).toBe("Định dạng ảnh không hợp lệ.");

      const unexpectedErr = new Error("ENOENT: internal /var/secret/path");
      expect(formatUploadErrorMessage(unexpectedErr, 4)).toBe(
        "Không thể tải tệp lên lúc này. Vui lòng thử lại sau."
      );
    });
  });
});

describe("invariants-core: article thumbnail key extraction & orphan cleanup", () => {
  test("extractArticleThumbnailKey only extracts managed article keys and skips /assets & external URLs", () => {
    expect(extractArticleThumbnailKey("/uploads/articles/article-thumb-abc123.webp")).toBe(
      "article-thumb-abc123.webp"
    );
    expect(
      extractArticleThumbnailKey(
        "https://res.cloudinary.com/demo/image/upload/v123/vnitjobs/articles/article-thumb-xyz.webp"
      )
    ).toBe("article-thumb-xyz.webp");
    expect(extractArticleThumbnailKey("/assets/images/demo/demo1.png")).toBe("");
    expect(extractArticleThumbnailKey("https://example.com/photo.jpg")).toBe("");
    expect(extractArticleThumbnailKey("/uploads/articles/../../etc/passwd")).toBe("");
    expect(extractArticleThumbnailKey("/assets/images/demo/demo1.png", "article-thumb-explicit.webp")).toBe(
      "article-thumb-explicit.webp"
    );
  });

  test("postCreate rolls back uploaded article thumbnail when DB create fails", async () => {
    await new Promise((resolve, reject) => {
      jest.isolateModules(async () => {
        try {
          const mockDeleteFile = jest.fn().mockResolvedValue(undefined);
          const mockUploadThumb = jest.fn().mockResolvedValue({
            url: "/uploads/articles/article-thumb-fail1.webp",
            key: "article-thumb-fail1.webp",
          });
          const mockCreateArticle = jest.fn().mockRejectedValue(new Error("DB write failed"));

          jest.doMock("../src/services/storage.service", () => ({
            uploadArticleThumbnail: mockUploadThumb,
            deleteFile: mockDeleteFile,
          }));
          jest.doMock("../src/services/blog.service", () => ({
            createArticle: mockCreateArticle,
          }));
          jest.doMock("../src/services/ai.service", () => ({}));
          jest.doMock("../src/services/audit.service", () => ({ logAdminAction: jest.fn() }));

          const adminArticleController = require("../src/controllers/admin/adminArticle.controller");
          const req = {
            body: { title: "Test", summary: "Summary", content: "<p>Body</p>" },
            file: { buffer: Buffer.from("fake"), originalname: "a.png" },
            admin: { _id: "507f1f77bcf86cd799439011" },
            flash: jest.fn(),
            ip: "127.0.0.1",
          };
          const res = {
            locals: { adminPath: "admin" },
            redirect: jest.fn(),
          };

          await adminArticleController.postCreate(req, res);
          expect(mockDeleteFile).toHaveBeenCalledWith("article-thumb-fail1.webp", "articles");
          expect(res.redirect).toHaveBeenCalledWith("/admin/articles/create");
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  });
});

describe("invariants-core: hybrid rate limit handler", () => {
  test("jobAlertLimitHandler returns 429 JSON when Content-Type is application/json", () => {
    const req = {
      xhr: false,
      headers: { accept: "*/*" },
      is: (type) => type === "application/json",
      flash: jest.fn(),
    };
    const json = jest.fn();
    const res = {
      setHeader: jest.fn(),
      status: jest.fn(() => ({ json })),
      redirect: jest.fn(),
    };

    jobAlertLimitHandler(req, res);
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", 900);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, code: "RATE_LIMITED" })
    );
  });

  test("createHybridRateLimitHandler flashes and redirects for browser form requests", () => {
    const handler = createHybridRateLimitHandler({
      message: "Too many requests",
      redirectFallback: "/contact",
      retryAfterSeconds: 120,
    });
    const req = {
      xhr: false,
      headers: { accept: "text/html" },
      is: () => false,
      flash: jest.fn(),
    };
    const res = {
      setHeader: jest.fn(),
      status: jest.fn(),
      redirect: jest.fn(),
    };

    handler(req, res);
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", 120);
    expect(req.flash).toHaveBeenCalledWith("error", "Too many requests");
    expect(res.redirect).toHaveBeenCalledWith("/contact");
  });
});

describe("invariants-core: refactored utils behavior", () => {
  test("formatJobDescription formats headings and list items cleanly", () => {
    const html = formatJobDescription("Yêu cầu công việc:\n- Node.js\n- MongoDB");
    expect(html).toContain("<h3>Yêu cầu công việc:</h3>");
    expect(html).toContain("<li>Node.js</li>");
    expect(html).toContain("<li>MongoDB</li>");
  });

  test("damerauLevenshtein handles transpositions accurately", () => {
    expect(damerauLevenshtein("react", "raect")).toBe(1);
    expect(damerauLevenshtein("node", "node")).toBe(0);
    expect(damerauLevenshtein("", "abc")).toBe(3);
  });
});

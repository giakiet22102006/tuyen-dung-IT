const crypto = require("crypto");
const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const hpp = require("hpp");
const env = require("./config/env");
const { logger, redactUrlSecrets } = require("./utils/logger");
const { initSentry, captureException, isSentryEnabled, flushSentry } = require("./utils/sentry");

const requestContextMiddleware = require("./middlewares/requestContext.middleware");
const flashMiddleware = require("./middlewares/flash.middleware");
const { authenticateUser, authenticateAdmin } = require("./middlewares/auth.middleware");
const localsMiddleware = require("./middlewares/locals.middleware");
const { apiRateLimiter } = require("./middlewares/rateLimit.middleware");
const { noSqlSanitizeMiddleware, getSafeBackRedirect } = require("./utils/securityHelpers");

const clientRoutes = require("./routes/client.route");
const candidateRoutes = require("./routes/candidate.route");
const employerRoutes = require("./routes/employer.route");
const adminRoutes = require("./routes/admin.route");
const aiRoutes = require("./routes/ai.route");

const app = express();
app.locals.isShuttingDown = false;

initSentry();

if (env.NODE_ENV === "production" && env.STORAGE_DRIVER !== "cloudinary") {
  logger.warn(
    { storageDriver: env.STORAGE_DRIVER },
    "Production is running without external object storage (STORAGE_DRIVER !== 'cloudinary'); configure external object storage instead of relying on MongoDB StoredFile fallback."
  );
}

const DB_READY_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

// Trust proxy if configured or running behind Vercel edge proxy
if (env.TRUST_PROXY || Boolean(process.env.VERCEL)) {
  app.set("trust proxy", 1);
}

// Structured request logging + correlation ID (X-Request-Id)
app.use(requestContextMiddleware);

// Generate per-request CSP nonce + restrictive Permissions-Policy header
app.use((req, res, next) => {
  res.locals.cspNonce = crypto.randomBytes(16).toString("base64");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );
  next();
});

// Security headers with Helmet
app.use(
  helmet({
    frameguard: { action: "deny" },
    noSniff: true,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          (req, res) => `'nonce-${res.locals.cspNonce}'`,
          "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js",
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://cdnjs.cloudflare.com",
          "https://fonts.googleapis.com",
        ],
        fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https://accounts.google.com", "https://oauth2.googleapis.com"],
        formAction: ["'self'", "https://accounts.google.com"],
        frameSrc: [
          "'self'",
          "https://www.google.com",
          "https://maps.google.com",
          "https://accounts.google.com",
        ],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// Compression tối ưu hóa tốc độ tải trang
app.use(
  compression({
    threshold: 512,
    level: 6,
  })
);

// Healthcheck endpoints đặt TRƯỚC DB/auth middleware để probe luôn trả JSON nhanh,
// không bị chặn bởi HTML 500 error page khi MongoDB mất kết nối.
// - /healthz: Liveness probe (process sống & chưa bước vào graceful shutdown)
// - /health:  Readiness probe (kiểm tra cả trạng thái kết nối MongoDB + draining)
app.get("/healthz", (req, res) => {
  if (req.app.locals.isShuttingDown) {
    return res.status(503).json({ status: "shutting_down" });
  }
  return res.status(200).json({ status: "ok" });
});

const { connectDB } = require("./config/db");

app.get("/health", async (req, res) => {
  const shuttingDown = Boolean(req.app.locals.isShuttingDown);

  // Trên Vercel Serverless không chạy server.js boot, nên cold-start instance
  // chưa lazy-connect MongoDB cho tới request đầu tiên. Chủ động kết nối nhanh
  // để readiness probe phản ánh đúng sức khỏe DB Atlas thay vì báo 503 giả.
  if (process.env.VERCEL && !shuttingDown && mongoose.connection.readyState !== 1) {
    try {
      await connectDB();
    } catch (err) {
      // Giữ nguyên readyState hiện tại để trả về 503 degraded JSON sạch
      logger.debug({ err }, "Health probe connectDB failed");
    }
  }

  const dbState = mongoose.connection.readyState;
  const dbLabel = DB_READY_STATES[dbState] || "unknown";
  const isReady = !shuttingDown && dbState === 1;

  let status = "degraded";
  if (shuttingDown) {
    status = "shutting_down";
  } else if (isReady) {
    status = "ok";
  }
  return res.status(isReady ? 200 : 503).json({
    status,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    checks: {
      database: dbLabel,
    },
  });
});

// RFC 8288 Link discovery headers cho AI Agents trên các public GET/HEAD responses
const AGENT_DISCOVERY_LINK_HEADER = [
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</openapi.json>; rel="service-desc"; type="application/openapi+json"',
  '</docs>; rel="service-doc"; type="text/html"',
  '</.well-known/mcp/server-card.json>; rel="describedby"; type="application/json"',
  '</.well-known/ai-catalog.json>; rel="ai-catalog"; type="application/json"',
  '</.well-known/agent-skills/index.json>; rel="agent-skills"; type="application/json"',
].join(", ");

app.use((req, res, next) => {
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    !req.path.startsWith("/assets") &&
    !req.path.startsWith("/uploads")
  ) {
    res.setHeader("Link", AGENT_DISCOVERY_LINK_HEADER);
  }
  next();
});

const STATIC_DB_BYPASS_PATHS = new Set([
  "/favicon.ico",
  "/manifest.webmanifest",
  "/sw.js",
  "/offline.html",
  "/robots.txt",
  "/llms.txt",
  "/llms-full.txt",
  "/openapi.json",
]);

function shouldBypassDbConnection(req) {
  if (req.path.startsWith("/assets") || req.path.startsWith("/uploads")) return true;
  if (STATIC_DB_BYPASS_PATHS.has(req.path)) return true;
  if (req.path.startsWith("/.well-known/")) {
    return req.path !== "/.well-known/search" && !(req.method === "POST" && req.path === "/.well-known/mcp");
  }
  return false;
}

// Database connection middleware (cho serverless & standard)
app.use(async (req, res, next) => {
  // Bỏ qua tài nguyên tĩnh & tệp định danh máy đọc (ngoại trừ endpoint cần query MongoDB)
  if (shouldBypassDbConnection(req)) {
    return next();
  }
  try {
    await connectDB();
    next();
  } catch (err) {
    logger.error({ err, reqId: req.id, path: redactUrlSecrets(req.originalUrl) }, "Database connection failure");
    if (env.NODE_ENV === "production") {
      return res.status(500).send(`
        <div style="font-family: sans-serif; padding: 40px; text-align: center;">
          <h2 style="color: #dc2626;">Hệ thống tạm thời gián đoạn</h2>
          <p>Không thể xử lý yêu cầu vào lúc này. Vui lòng thử lại sau ít phút.</p>
        </div>
      `);
    }
    const displayError = String(err.message || "").replace(/[&<>"']/g, (s) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[s] || s));
    return res.status(500).send(`
      <div style="font-family: sans-serif; padding: 40px; text-align: center;">
        <h2 style="color: #dc2626;">❌ Không thể kết nối cơ sở dữ liệu MongoDB</h2>
        <p>Chi tiết: <strong>${displayError}</strong></p>
        <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 16px; margin: 20px auto; max-width: 600px; text-align: left;">
          <p><strong>Nguyên nhân phổ biến nhất trên Vercel:</strong></p>
          <p>Trên <strong>MongoDB Atlas</strong>, bạn chưa mở quyền truy cập IP cho Cloud.</p>
          <ol>
            <li>Vào <a href="https://cloud.mongodb.com/" target="_blank" rel="noopener noreferrer">cloud.mongodb.com</a></li>
            <li>Chọn mục <strong>Network Access</strong> (ở menu bên trái)</li>
            <li>Bấm <strong>Add IP Address</strong> &rarr; chọn <strong>ALLOW ACCESS FROM ANYWHERE</strong> (IP <code>0.0.0.0/0</code>)</li>
            <li>Bấm <strong>Confirm</strong> và đợi 1 phút rồi F5 tải lại trang.</li>
          </ol>
        </div>
      </div>
    `);
  }
});

// Body parsing, NoSQL operator sanitization & HTTP Parameter Pollution (HPP) protection
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use("/.well-known/search", express.text({ type: "text/plain", limit: "64kb" }));
app.use(noSqlSanitizeMiddleware);
app.use(hpp({ whitelist: ["skill", "city", "position", "workingForm", "benefit", "benefits", "ids"] }));
app.use(cookieParser(env.COOKIE_SECRET));

// Static files với maxAge 1 năm + immutable (assets dùng ?v=... và uploads dùng random 24-hex key)
app.use(
  "/assets",
  express.static(path.join(__dirname, "../public/assets"), {
    maxAge: "365d",
    immutable: true,
    etag: true,
  })
);
const uploadStaticDir = process.env.VERCEL ? "/tmp/uploads" : path.join(__dirname, "../public/uploads");
app.use(
  "/uploads",
  express.static(uploadStaticDir, {
    maxAge: "365d",
    immutable: true,
    etag: true,
  })
);

// Phục hồi ảnh đã upload từ StoredFile (MongoDB) nếu Vercel /tmp cold-start làm mất file cache
const { getStoredPublicFile } = require("./services/storage.service");
app.get("/uploads/:subfolder/:key", async (req, res, next) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      await connectDB();
    }
    const stored = await getStoredPublicFile(req.params.subfolder, req.params.key);
    if (!stored) return next();
    res.setHeader("Content-Type", stored.contentType || "image/webp");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.send(stored.buffer);
  } catch (err) {
    logger.warn(
      { err, subfolder: req.params.subfolder, key: req.params.key },
      "Failed to restore uploaded file from StoredFile"
    );
    return next();
  }
});

// View engine với Pug compiled view cache
app.set("views", path.join(__dirname, "../views"));
app.set("view engine", "pug");
if (env.NODE_ENV === "production" || process.env.VERCEL) {
  app.enable("view cache");
}

// Global middlewares
app.use(flashMiddleware);
app.use(authenticateUser);
app.use(authenticateAdmin);
app.use(localsMiddleware);

// Rate limiting & versioning headers cho REST APIs & MCP endpoints (RFC standard rate-limit headers)
app.use("/api", (req, res, next) => {
  res.setHeader("API-Version", "1.0.0");
  next();
}, apiRateLimiter);
app.use("/mcp", apiRateLimiter);
app.use("/.well-known/mcp", apiRateLimiter);
app.use("/.well-known/mcp.json", apiRateLimiter);
app.use("/.well-known/api-catalog", apiRateLimiter);
app.use("/.well-known/ai-catalog.json", apiRateLimiter);
app.use("/.well-known/ard.json", apiRateLimiter);
app.use("/.well-known/agent-skills", apiRateLimiter);
app.use("/.well-known/skills", apiRateLimiter);
app.use("/.well-known/search", apiRateLimiter);

// Mount routes
app.use("/", clientRoutes);
app.use("/candidate", candidateRoutes);
app.use("/employer", employerRoutes);
app.use("/" + env.ADMIN_PATH, adminRoutes);
app.use("/api/ai", aiRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404);
  res.vary("Accept");

  const accept = req.get("accept") || "";

  // Check if client explicitly requests Markdown or prefers Markdown over HTML
  const wantsMarkdown =
    accept.includes("text/markdown") &&
    (!accept.includes("text/html") || req.accepts(["text/markdown", "text/html"]) === "text/markdown");

  if (wantsMarkdown) {
    const baseUrl = env.APP_URL;
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    return res.send(
`# 404 - Not Found

The requested resource was not found on VN.ITJobs.
Địa chỉ hoặc tài nguyên bạn yêu cầu không tồn tại trên hệ thống VN.ITJobs.

Please refer to the following available resources:
- AI Agent Discovery Index: [${baseUrl}/llms.txt](${baseUrl}/llms.txt)
- Agent Instructions: [${baseUrl}/.well-known/agent-instructions.md](${baseUrl}/.well-known/agent-instructions.md)
- Developer Portal & API Docs: [${baseUrl}/docs](${baseUrl}/docs)
- OpenAPI Specification: [${baseUrl}/openapi.json](${baseUrl}/openapi.json)
- Model Context Protocol (MCP) Server: [${baseUrl}/mcp](${baseUrl}/mcp)
- XML Sitemap: [${baseUrl}/sitemap.xml](${baseUrl}/sitemap.xml)
- Homepage: [${baseUrl}/](${baseUrl}/)
`
    );
  }

  if (req.xhr || accept.includes("application/json") || req.path.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.json({
      success: false,
      error: "NotFound",
      message: "Tài nguyên hoặc đường dẫn yêu cầu không tồn tại (404 Not Found).",
      links: {
        homepage: "/",
        docs: "/docs",
        llms: "/llms.txt",
        sitemap: "/sitemap.xml",
      },
    });
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.render("pages/404", {
    title: "404 - Không tìm thấy trang | VN.ITJobs",
  }, (err, html) => {
    if (err) {
      return res.send(
        `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>404 - Không tìm thấy trang | VN.ITJobs</title></head><body><h1>404 - Không tìm thấy trang</h1><p>Địa chỉ bạn yêu cầu không tồn tại trên hệ thống VN.ITJobs.</p><p><a href="/">Quay về Trang chủ</a> | <a href="/docs">Tài liệu API</a> | <a href="/llms.txt">llms.txt</a> | <a href="/sitemap.xml">Sitemap</a></p></body></html>`
      );
    }
    return res.send(html);
  });
});

function isJsonErrorRequest(req) {
  return Boolean(req.xhr || req.headers.accept?.includes("json") || req.path.startsWith("/api"));
}

function handleCsrfError(req, res) {
  if (isJsonErrorRequest(req)) {
    return res.status(403).json({ success: false, message: "Mã bảo mật (CSRF) không hợp lệ hoặc đã hết hạn." });
  }
  if (req.flash) {
    req.flash("error", "Phiên làm việc đã hết hạn hoặc mã bảo mật (CSRF) không hợp lệ. Vui lòng thử lại.");
  }
  return res.redirect(getSafeBackRedirect(req, "/"));
}

// Error handler (CSRF & server errors)
app.use(async (err, req, res, _next) => {
  if (err.code === "EBADCSRFTOKEN" || err.message?.includes("csrf")) {
    return handleCsrfError(req, res);
  }

  logger.error(
    { err, reqId: req.id, path: redactUrlSecrets(req.originalUrl), method: req.method },
    "Unhandled server error"
  );
  captureException(err, { reqId: req.id, path: req.path });
  if (process.env.VERCEL && isSentryEnabled()) {
    await flushSentry(2000);
  }
  if (isJsonErrorRequest(req)) {
    const message =
      env.NODE_ENV === "production"
        ? "Đã xảy ra lỗi máy chủ nội bộ."
        : "Đã xảy ra lỗi máy chủ nội bộ: " + err.message;
    return res.status(500).json({ success: false, message });
  }
  res.status(500).render(
    "pages/500",
    {
      title: "500 - Lỗi máy chủ nội bộ | VN.ITJobs",
      message: env.NODE_ENV === "production" ? "" : err.message,
    },
    (renderErr, html) => {
      if (renderErr) {
        return res.send("Đã xảy ra lỗi máy chủ nội bộ (500)");
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.send(html);
    }
  );
});

module.exports = app;

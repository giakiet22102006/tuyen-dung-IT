const app = require("./app");
const env = require("./config/env");
const { connectDB, closeDB } = require("./config/db");
const { logger } = require("./utils/logger");

const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * Tạo handler graceful shutdown có idempotency guard và safety timeout.
 * - Đánh dấu app đang draining để /health & /healthz trả 503 (cắt traffic mới từ Load Balancer).
 * - Đóng các HTTP keep-alive idle connections để server.close() không bị treo vô hạn.
 * - Dùng timer .unref() để ép thoát trước khi Docker/K8s gửi SIGKILL sau grace period.
 */
const createShutdownHandler = ({
  getServer,
  closeDatabase = closeDB,
  onShuttingDown = () => {},
  timeoutMs = SHUTDOWN_TIMEOUT_MS,
  exit = process.exit,
} = {}) => {
  let isShuttingDown = false;

  return async (signal) => {
    if (isShuttingDown) {
      logger.info({ signal }, "Shutdown already in progress, ignoring duplicate signal");
      return;
    }
    isShuttingDown = true;
    onShuttingDown();
    logger.info({ signal }, "Received shutdown signal, starting graceful shutdown");

    const forceTimer = setTimeout(() => {
      logger.error({ timeoutMs }, "Graceful shutdown timed out, forcing process exit");
      exit(1);
    }, timeoutMs);
    if (typeof forceTimer.unref === "function") {
      forceTimer.unref();
    }

    const server = typeof getServer === "function" ? getServer() : null;
    if (!server) {
      try {
        await closeDatabase();
        clearTimeout(forceTimer);
        exit(0);
      } catch (dbErr) {
        logger.error({ err: dbErr }, "Error closing MongoDB connection during shutdown");
        clearTimeout(forceTimer);
        exit(1);
      }
      return;
    }

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, "Error closing HTTP server during shutdown");
      } else {
        logger.info("HTTP server closed");
      }

      try {
        await closeDatabase();
        clearTimeout(forceTimer);
        exit(closeErr ? 1 : 0);
      } catch (dbErr) {
        logger.error({ err: dbErr }, "Error closing MongoDB connection during shutdown");
        clearTimeout(forceTimer);
        exit(1);
      }
    });

    // Đóng ngay các keep-alive socket đang rảnh (Node >= 18.2) để không chờ client timeout
    if (typeof server.closeIdleConnections === "function") {
      server.closeIdleConnections();
    }
  };
};

const startServer = async () => {
  if (env.NODE_ENV !== "test") {
    await connectDB();
  }

  let server;
  const handleExit = createShutdownHandler({
    getServer: () => server,
    onShuttingDown: () => {
      app.locals.isShuttingDown = true;
    },
  });

  server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV, url: `http://localhost:${env.PORT}` },
      "VN.ITJobs Server started"
    );
  });

  server.on("error", (err) => {
    logger.error({ err }, "HTTP server error");
    process.exit(1);
  });

  process.on("SIGINT", () => handleExit("SIGINT"));
  process.on("SIGTERM", () => handleExit("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled Promise Rejection");
    handleExit("unhandledRejection");
  });
  process.on("uncaughtException", (err) => {
    logger.error({ err }, "Uncaught Exception");
    handleExit("uncaughtException");
  });

  return server;
};

if (require.main === module) {
  startServer().catch((err) => {
    logger.error({ err }, "Failed to start server");
    process.exit(1);
  });
}

module.exports = { startServer, createShutdownHandler, SHUTDOWN_TIMEOUT_MS };

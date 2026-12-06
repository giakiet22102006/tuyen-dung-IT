const Sentry = require("@sentry/node");
const env = require("../config/env");
const { logger } = require("./logger");

let sentryInitialized = false;

const isSentryEnabled = () => sentryInitialized;

const initSentry = () => {
  if (sentryInitialized) {
    return true;
  }

  const dsn = typeof env.SENTRY_DSN === "string" ? env.SENTRY_DSN.trim() : "";
  if (!dsn || env.NODE_ENV === "test") {
    return false;
  }

  try {
    Sentry.init({
      dsn,
      environment: env.NODE_ENV,
      tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1.0,
    });
    sentryInitialized = true;
    logger.info({ environment: env.NODE_ENV }, "Sentry error tracking initialized");
    return true;
  } catch (err) {
    logger.error({ err }, "Failed to initialize Sentry");
    return false;
  }
};

const captureException = (err, context = {}) => {
  if (!sentryInitialized || !err) {
    return null;
  }

  try {
    if (typeof Sentry.withScope === "function") {
      return Sentry.withScope((scope) => {
        if (context && typeof context === "object") {
          if (context.reqId && typeof scope.setTag === "function") {
            scope.setTag("reqId", String(context.reqId));
          }
          if (context.path && typeof scope.setTag === "function") {
            scope.setTag("path", String(context.path));
          }
          if (typeof scope.setExtras === "function") {
            scope.setExtras(context);
          }
        }
        return Sentry.captureException(err);
      });
    }
    return Sentry.captureException(err, { extra: context });
  } catch (captureErr) {
    logger.error({ err: captureErr }, "Failed to send exception to Sentry");
    return null;
  }
};

const flushSentry = async (timeoutMs = 2000) => {
  if (!sentryInitialized || typeof Sentry.flush !== "function") {
    return true;
  }
  try {
    return await Sentry.flush(timeoutMs);
  } catch (err) {
    logger.warn({ err }, "Failed to flush Sentry events");
    return false;
  }
};

module.exports = {
  initSentry,
  captureException,
  flushSentry,
  isSentryEnabled,
};

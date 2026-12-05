const pino = require("pino");
const env = require("../config/env");

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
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
  "*.password",
  "*.token",
  "*.secret",
  "*.*.password",
  "*.*.token",
  "*.*.secret",
  "*.*.authorization",
];

const SENSITIVE_QUERY_PARAM_REGEX =
  /([?&#])(token|resetToken|code|otp|secret|password|key|access_token)=([^&#]*)/gi;

/**
 * Thay thế giá trị các query/fragment parameter nhạy cảm trong URL thành [Redacted]
 * trước khi ghi vào structured access logs.
 */
const redactUrlSecrets = (rawUrl) => {
  if (typeof rawUrl !== "string" || !rawUrl) return rawUrl;
  return rawUrl.replace(SENSITIVE_QUERY_PARAM_REGEX, "$1$2=[Redacted]");
};

const resolveLogLevel = () => {
  if (process.env.NODE_ENV === "test" && !process.env.LOG_LEVEL) {
    return "silent";
  }
  return env.LOG_LEVEL;
};

const createLogger = (options = {}, destination) => {
  const pinoOptions = {
    level: resolveLogLevel(),
    redact: {
      paths: REDACT_PATHS,
      censor: "[Redacted]",
    },
    base: {
      service: "vn-itjobs",
    },
    ...options,
  };

  return destination ? pino(pinoOptions, destination) : pino(pinoOptions);
};

const logger = createLogger();

module.exports = logger;
module.exports.logger = logger;
module.exports.createLogger = createLogger;
module.exports.REDACT_PATHS = REDACT_PATHS;
module.exports.resolveLogLevel = resolveLogLevel;
module.exports.redactUrlSecrets = redactUrlSecrets;

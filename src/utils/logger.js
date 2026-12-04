const pino = require("pino");
const env = require("../config/env");

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
  "*.password",
  "*.token",
  "*.secret",
];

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

import pino from "pino";

const isTest = process.env.NODE_ENV === "test";
const level = isTest ? "silent" : (process.env.LOG_LEVEL ?? "info");

export const logger = pino({
  level,
  base: {
    service: "vn-itjobs-v2",
  },
  redact: {
    paths: [
      "password",
      "token",
      "secret",
      "authorization",
      "cookie",
      "req.headers.authorization",
      "req.headers.cookie",
    ],
    censor: "[REDACTED]",
  },
});

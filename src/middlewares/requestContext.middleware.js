const crypto = require("crypto");
const pinoHttp = require("pino-http");
const { logger } = require("../utils/logger");

const REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{8,64}$/;

const resolveRequestId = (incomingHeader) => {
  if (typeof incomingHeader === "string" && REQUEST_ID_REGEX.test(incomingHeader)) {
    return incomingHeader;
  }
  return crypto.randomUUID();
};

const httpLogger = pinoHttp({
  logger,
  genReqId: (req) => req.id,
  autoLogging: {
    ignore: (req) => {
      const url = req.url || "";
      return url === "/healthz" || url.startsWith("/assets/") || url === "/favicon.ico";
    },
  },
});

const requestContextMiddleware = (req, res, next) => {
  const requestId = resolveRequestId(req.headers["x-request-id"]);
  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);
  return httpLogger(req, res, next);
};

module.exports = requestContextMiddleware;
module.exports.requestContextMiddleware = requestContextMiddleware;
module.exports.REQUEST_ID_REGEX = REQUEST_ID_REGEX;
module.exports.resolveRequestId = resolveRequestId;

import pino from "pino";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers.set-cookie",
      "*.signature",
      "*.token",
    ],
    censor: "[redacted]",
  },
});

export const requestLogger = pinoHttp({
  logger,
  genReqId: (request) => {
    const incoming = request.headers["x-request-id"];
    return typeof incoming === "string" && incoming.length > 0
      ? incoming
      : randomUUID();
  },
  customLogLevel: (_request, response, error) => {
    if (error || response.statusCode >= 500) {
      return "error";
    }

    if (response.statusCode >= 400) {
      return "warn";
    }

    return "info";
  },
});

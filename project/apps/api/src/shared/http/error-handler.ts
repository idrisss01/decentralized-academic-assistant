import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "./errors";
import { logger } from "../logging/logger";

export const notFoundHandler: RequestHandler = (request, _response, next) => {
  next(
    new AppError({
      code: "ROUTE_NOT_FOUND",
      statusCode: 404,
      message: `No route registered for ${request.method} ${request.originalUrl}.`,
    }),
  );
};

export const errorHandler: ErrorRequestHandler = (
  error,
  request,
  response,
  _next,
) => {
  const normalized = normalizeError(error);

  if (normalized.statusCode >= 500) {
    logger.error({ error, requestId: request.id }, "Unhandled API error");
  } else {
    logger.warn({ error: normalized, requestId: request.id }, "Request failed");
  }

  response.status(normalized.statusCode).json({
    error: {
      code: normalized.code,
      message: normalized.expose
        ? normalized.message
        : "Internal server error.",
      details: normalized.expose ? normalized.details : undefined,
      requestId: request.id,
    },
  });
};

const normalizeError = (error: unknown): AppError => {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof ZodError) {
    return new AppError({
      code: "VALIDATION_ERROR",
      statusCode: 400,
      message: "Request validation failed.",
      details: error.flatten(),
    });
  }

  if (error instanceof Error) {
    return new AppError({
      code: "INTERNAL_ERROR",
      statusCode: 500,
      message: error.message,
      expose: false,
    });
  }

  return new AppError({
    code: "INTERNAL_ERROR",
    statusCode: 500,
    message: "Unknown error.",
    expose: false,
  });
};

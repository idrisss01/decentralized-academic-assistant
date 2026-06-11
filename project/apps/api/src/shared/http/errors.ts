export interface AppErrorOptions {
  code: string;
  statusCode: number;
  message: string;
  details?: unknown;
  expose?: boolean;
}

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;
  public readonly expose: boolean;

  public constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
    this.expose = options.expose ?? options.statusCode < 500;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError({ code: "BAD_REQUEST", statusCode: 400, message, details });

export const unauthorized = (message = "Authentication is required.") =>
  new AppError({ code: "UNAUTHORIZED", statusCode: 401, message });

export const forbidden = (
  message = "You are not allowed to perform this action.",
) => new AppError({ code: "FORBIDDEN", statusCode: 403, message });

export const notFound = (message = "Resource not found.") =>
  new AppError({ code: "NOT_FOUND", statusCode: 404, message });

export const conflict = (message: string, details?: unknown) =>
  new AppError({ code: "CONFLICT", statusCode: 409, message, details });

export const notImplemented = (message: string, details?: unknown) =>
  new AppError({
    code: "INTEGRATION_NOT_WIRED",
    statusCode: 501,
    message,
    details,
    expose: true,
  });

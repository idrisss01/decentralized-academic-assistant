import type { RequestHandler } from "express";
import { forbidden, unauthorized } from "../../shared/http/errors";
import type { AuthService } from "./auth.service";

export const createAuthMiddleware =
  (authService: AuthService): RequestHandler =>
  async (request, _response, next) => {
    try {
      const header = request.headers.authorization;

      if (!header?.startsWith("Bearer ")) {
        throw unauthorized();
      }

      const token = header.slice("Bearer ".length).trim();
      request.auth = await authService.authenticateBearerToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };

export const requireRole =
  (...roleIds: string[]): RequestHandler =>
  (request, _response, next) => {
    if (!request.auth) {
      next(unauthorized());
      return;
    }

    const hasRole = request.auth.roles.some((role) =>
      roleIds.includes(role.id),
    );

    if (!hasRole) {
      next(forbidden(`Required role missing: ${roleIds.join(" or ")}.`));
      return;
    }

    next();
  };

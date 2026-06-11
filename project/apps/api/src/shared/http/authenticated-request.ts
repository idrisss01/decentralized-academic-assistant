import type { Request } from "express";
import { unauthorized } from "./errors";

export const requireAuth = (request: Request) => {
  if (!request.auth) {
    throw unauthorized();
  }

  return request.auth;
};

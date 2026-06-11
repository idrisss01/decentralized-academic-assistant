import type { AuthPrincipal } from "../../modules/auth/auth.types";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPrincipal;
      id?: string;
    }
  }
}

export {};

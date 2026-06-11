import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";
import { createAuthMiddleware } from "./auth.middleware";
import { AuthController } from "./auth.controller";

export const createAuthRoutes = (dependencies: ApiDependencies): Router => {
  const router = Router();
  const controller = new AuthController(dependencies.authService);
  const authenticate = createAuthMiddleware(dependencies.authService);

  router.post("/nonce", controller.requestNonce);
  router.post("/verify", controller.verifySignature);
  router.post("/dev-session", controller.createDevSession);
  router.get("/me", authenticate, controller.me);

  return router;
};

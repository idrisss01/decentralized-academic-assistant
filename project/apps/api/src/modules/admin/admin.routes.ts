import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";
import { requireRole } from "../auth/auth.middleware";
import { AdminController } from "./admin.controller";

export const createAdminRoutes = (dependencies: ApiDependencies): Router => {
  const router = Router();
  const controller = new AdminController(dependencies.blockchainService);

  router.get("/summary", requireRole("admin"), controller.summary);
  router.post("/groups/assign", requireRole("admin"), controller.assignGroup);

  return router;
};

import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";
import { requireRole } from "../auth/auth.middleware";
import { AnnouncementsController } from "./announcements.controller";

export const createAnnouncementsRoutes = (
  dependencies: ApiDependencies,
): Router => {
  const router = Router();
  const controller = new AnnouncementsController(
    dependencies.announcementsService,
  );

  router.get("/", controller.list);
  router.post(
    "/",
    requireRole("admin", "announcements:write"),
    controller.create,
  );
  router.get("/:id", controller.getById);

  return router;
};

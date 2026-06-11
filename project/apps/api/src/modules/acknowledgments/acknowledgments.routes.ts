import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";
import { AcknowledgmentsController } from "./acknowledgments.controller";

export const createAcknowledgmentsRoutes = (
  dependencies: ApiDependencies,
): Router => {
  const router = Router();
  const controller = new AcknowledgmentsController(
    dependencies.acknowledgmentsService,
  );

  router.get("/", controller.list);
  router.post("/:announcementId", controller.create);

  return router;
};

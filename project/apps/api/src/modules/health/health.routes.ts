import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";

export const createHealthRoutes = (dependencies: ApiDependencies): Router => {
  const router = Router();

  router.get("/", (_request, response) => {
    response.status(200).json({
      status: "ok",
      service: "academic-assistant-api",
      timestamp: new Date().toISOString(),
      blockchain: dependencies.blockchainService.getIntegrationStatus(),
    });
  });

  router.get("/ready", (_request, response) => {
    response.status(200).json({ ready: true });
  });

  return router;
};

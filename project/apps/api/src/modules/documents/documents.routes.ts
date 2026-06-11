import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env";
import type { ApiDependencies } from "../../dependencies";
import { requireRole } from "../auth/auth.middleware";
import { DocumentsController } from "./documents.controller";

export const createDocumentsRoutes = (
  dependencies: ApiDependencies,
): Router => {
  const router = Router();
  const controller = new DocumentsController(dependencies.documentsService);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.MAX_UPLOAD_BYTES },
  });

  router.get("/", controller.list);
  router.post(
    "/",
    requireRole("admin", "documents:write"),
    controller.register,
  );
  router.post(
    "/upload",
    requireRole("admin", "documents:write"),
    upload.single("file"),
    controller.upload,
  );
  router.post("/verify", controller.verify);
  router.get("/:id", controller.getById);

  return router;
};

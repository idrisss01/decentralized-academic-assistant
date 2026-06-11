import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env, corsOrigin } from "./config/env";
import { createDependencies, type ApiDependencies } from "./dependencies";
import { createAcknowledgmentsRoutes } from "./modules/acknowledgments/acknowledgments.routes";
import { createAdminRoutes } from "./modules/admin/admin.routes";
import { createAnnouncementsRoutes } from "./modules/announcements/announcements.routes";
import { createAuthMiddleware } from "./modules/auth/auth.middleware";
import { createAuthRoutes } from "./modules/auth/auth.routes";
import { createChatRoutes } from "./modules/chat/chat.routes";
import { createDocumentsRoutes } from "./modules/documents/documents.routes";
import { createHealthRoutes } from "./modules/health/health.routes";
import { errorHandler, notFoundHandler } from "./shared/http/error-handler";
import { requestLogger } from "./shared/logging/logger";

export const createApp = (
  dependencies: ApiDependencies = createDependencies(),
) => {
  const app = express();
  const api = express.Router();
  const authenticate = createAuthMiddleware(dependencies.authService);

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: corsOrigin, credentials: false }));
  app.use(express.json({ limit: "2mb" }));
  app.use(requestLogger);

  api.use("/health", createHealthRoutes(dependencies));
  api.use("/auth", createAuthRoutes(dependencies));
  api.use(
    "/announcements",
    authenticate,
    createAnnouncementsRoutes(dependencies),
  );
  api.use("/documents", authenticate, createDocumentsRoutes(dependencies));
  api.use(
    "/acknowledgments",
    authenticate,
    createAcknowledgmentsRoutes(dependencies),
  );
  api.use("/chat", authenticate, createChatRoutes(dependencies));
  api.use("/admin", authenticate, createAdminRoutes(dependencies));

  app.use(env.API_BASE_PATH, api);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

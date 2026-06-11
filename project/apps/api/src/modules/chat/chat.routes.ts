import { Router } from "express";
import type { ApiDependencies } from "../../dependencies";
import { ChatController } from "./chat.controller";

export const createChatRoutes = (dependencies: ApiDependencies): Router => {
  const router = Router();
  const controller = new ChatController(dependencies.chatService);

  router.post("/", controller.create);

  return router;
};

import type { RequestHandler } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { requireAuth } from "../../shared/http/authenticated-request";
import { asyncHandler } from "../../shared/http/async-handler";
import type { ChatService } from "./chat.service";

const chatSchema = z.object({
  message: z.string().min(1).max(4000),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(10)
    .default(env.RAG_DEFAULT_LIMIT),
});

export class ChatController {
  public constructor(private readonly service: ChatService) {}

  public create: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const body = chatSchema.parse(request.body);
    const result = await this.service.answer(principal, body);
    response.status(200).json(result);
  });
}

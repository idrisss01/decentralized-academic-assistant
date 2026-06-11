import type { RequestHandler } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/http/async-handler";
import { requireAuth } from "../../shared/http/authenticated-request";
import type { AnnouncementsService } from "./announcements.service";

const listSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(25),
  cursor: z.string().optional(),
});

const paramsSchema = z.object({
  id: z.string().min(1),
});

const createSchema = z.object({
  title: z.string().min(1).max(180),
  body: z.string().min(1),
  groupIds: z.array(z.string().min(1)).default([]),
  category: z.string().min(1).max(60).optional(),
  chainTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
});

export class AnnouncementsController {
  public constructor(private readonly service: AnnouncementsService) {}

  public list: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const query = listSchema.parse(request.query);
    const announcements = await this.service.listForPrincipal(principal, query);
    response.status(200).json({ announcements });
  });

  public getById: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const { id } = paramsSchema.parse(request.params);
    const announcement = await this.service.getForPrincipal(principal, id);
    response.status(200).json({ announcement });
  });

  public create: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const body = createSchema.parse(request.body);
    const announcement = await this.service.create(principal, {
      ...body,
      chainTxHash: body.chainTxHash as `0x${string}` | undefined,
    });
    response.status(201).json({ announcement });
  });
}

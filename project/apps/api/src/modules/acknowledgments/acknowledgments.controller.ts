import type { RequestHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../shared/http/authenticated-request";
import { asyncHandler } from "../../shared/http/async-handler";
import type { AcknowledgmentsService } from "./acknowledgments.service";

const paramsSchema = z.object({
  announcementId: z.string().min(1),
});

const bodySchema = z.object({
  chainTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
});

export class AcknowledgmentsController {
  public constructor(private readonly service: AcknowledgmentsService) {}

  public create: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const { announcementId } = paramsSchema.parse(request.params);
    const body = bodySchema.parse(request.body ?? {});
    const acknowledgment = await this.service.acknowledgeAnnouncement(
      principal,
      announcementId,
      body.chainTxHash as `0x${string}` | undefined,
    );
    response.status(201).json({ acknowledgment });
  });

  public list: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const subjectId =
      typeof request.query.subjectId === "string"
        ? request.query.subjectId
        : undefined;
    const acknowledgments = await this.service.listForPrincipal(
      principal,
      subjectId,
    );
    response.status(200).json({ acknowledgments });
  });
}

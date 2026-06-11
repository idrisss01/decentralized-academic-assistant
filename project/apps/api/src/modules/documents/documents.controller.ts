import type { RequestHandler } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/http/async-handler";
import { requireAuth } from "../../shared/http/authenticated-request";
import { badRequest } from "../../shared/http/errors";
import type { DocumentsService } from "./documents.service";

const listSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(25),
  cursor: z.string().optional(),
});

const paramsSchema = z.object({
  id: z.string().min(1),
});

const registerSchema = z.object({
  title: z.string().min(1).max(180),
  description: z.string().max(2000).optional(),
  groupIds: z.array(z.string().min(1)).default([]),
  contentUri: z.string().url().optional(),
  checksum: z.string().min(1).optional(),
  contentBase64: z.string().min(1).optional(),
  mimeType: z.string().min(1).optional(),
  chainTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
});

const verifySchema = z.object({
  documentId: z.string().min(1).optional(),
  checksum: z.string().min(1).optional(),
  contentBase64: z.string().min(1).optional(),
});

const uploadSchema = z.object({
  title: z.string().min(1).max(180),
  description: z.string().max(2000).optional(),
  groupIds: z.preprocess(parseGroupIds, z.array(z.string().min(1)).default([])),
});

export class DocumentsController {
  public constructor(private readonly service: DocumentsService) {}

  public list: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const query = listSchema.parse(request.query);
    const documents = await this.service.listForPrincipal(principal, query);
    response.status(200).json({ documents });
  });

  public getById: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const { id } = paramsSchema.parse(request.params);
    const document = await this.service.getForPrincipal(principal, id);
    response.status(200).json({ document });
  });

  public register: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    const body = registerSchema.parse(request.body);
    const document = await this.service.register(principal, {
      ...body,
      chainTxHash: body.chainTxHash as `0x${string}` | undefined,
    });
    response.status(201).json({ document });
  });

  public upload: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    if (!request.file) {
      throw badRequest("A document file is required.");
    }

    const body = uploadSchema.parse(request.body);
    const document = await this.service.registerUpload(principal, {
      ...body,
      buffer: request.file.buffer,
      originalName: request.file.originalname,
      mimeType: request.file.mimetype,
    });
    response.status(201).json({ document });
  });

  public verify: RequestHandler = asyncHandler(async (request, response) => {
    const body = verifySchema.parse(request.body);
    const verification = await this.service.verify(body);
    response.status(200).json({ verification });
  });
}

function parseGroupIds(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value !== "string" || value.trim() === "") {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : value.split(",");
  } catch {
    return value.split(",").map((item) => item.trim());
  }
}

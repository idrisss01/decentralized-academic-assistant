import type { RequestHandler } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/http/async-handler";
import { requireAuth } from "../../shared/http/authenticated-request";
import type { AuthService } from "./auth.service";

const nonceSchema = z.object({
  walletAddress: z.string().min(1),
});

const verifySchema = z.object({
  walletAddress: z.string().min(1),
  nonce: z.string().uuid(),
  signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
});

export class AuthController {
  public constructor(private readonly authService: AuthService) {}

  public requestNonce: RequestHandler = asyncHandler(
    async (request, response) => {
      const body = nonceSchema.parse(request.body);
      const challenge = await this.authService.createNonce(body.walletAddress);
      response.status(201).json({ challenge });
    },
  );

  public verifySignature: RequestHandler = asyncHandler(
    async (request, response) => {
      const body = verifySchema.parse(request.body);
      const session = await this.authService.verifySignature(body);
      response.status(200).json({ session });
    },
  );

  public createDevSession: RequestHandler = asyncHandler(
    async (request, response) => {
      const body = nonceSchema.parse(request.body);
      const session = await this.authService.createDevSession(
        body.walletAddress,
      );
      response.status(201).json({ session });
    },
  );

  public me: RequestHandler = asyncHandler(async (request, response) => {
    const principal = requireAuth(request);
    response.status(200).json({ principal });
  });
}

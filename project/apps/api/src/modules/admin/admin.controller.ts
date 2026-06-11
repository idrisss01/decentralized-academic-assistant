import type { RequestHandler } from "express";
import { z } from "zod";
import { asyncHandler } from "../../shared/http/async-handler";
import type { BlockchainService } from "../blockchain/blockchain.service";

const membershipSchema = z.object({
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  groupId: z.string().min(1),
  chainTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
});

export class AdminController {
  public constructor(private readonly blockchainService: BlockchainService) {}

  public summary: RequestHandler = asyncHandler(async (_request, response) => {
    const [groups, roles] = await Promise.all([
      this.blockchainService.listGroups(),
      this.blockchainService.listRoles(),
    ]);
    response.status(200).json({
      groups,
      roles,
      blockchain: this.blockchainService.getIntegrationStatus(),
    });
  });

  public assignGroup: RequestHandler = asyncHandler(
    async (request, response) => {
      const body = membershipSchema.parse(request.body);
      const transaction = await this.blockchainService.addGroupMember({
        walletAddress: body.walletAddress as `0x${string}`,
        groupId: body.groupId,
        chainTxHash: body.chainTxHash as `0x${string}` | undefined,
      });
      response.status(202).json({ transaction });
    },
  );
}

import type { AuthPrincipal } from "../auth/auth.types";
import type { BlockchainService } from "../blockchain/blockchain.service";
import type { HexString } from "../blockchain/blockchain.types";
import { badRequest } from "../../shared/http/errors";

export class AcknowledgmentsService {
  public constructor(private readonly blockchainService: BlockchainService) {}

  public async acknowledgeAnnouncement(
    principal: AuthPrincipal,
    announcementId: string,
    chainTxHash?: HexString,
  ) {
    if (
      this.blockchainService.requiresTransactionProof("acknowledgment") &&
      !chainTxHash
    ) {
      throw badRequest(
        "A browser wallet transaction hash is required in contract mode.",
      );
    }

    return this.blockchainService.recordAcknowledgment({
      walletAddress: principal.walletAddress,
      subjectType: "announcement",
      subjectId: announcementId,
      chainTxHash,
    });
  }

  public async listForPrincipal(principal: AuthPrincipal, subjectId?: string) {
    return this.blockchainService.listAcknowledgments({
      walletAddress: principal.walletAddress,
      subjectType: "announcement",
      subjectId,
    });
  }
}

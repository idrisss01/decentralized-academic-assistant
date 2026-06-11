import { createHash, randomUUID } from "node:crypto";
import { badRequest, forbidden, notFound } from "../../shared/http/errors";
import type { AuthPrincipal } from "../auth/auth.types";
import {
  encodeTextToBytes32,
  sha256Bytes32,
} from "../blockchain/bytes32";
import type { BlockchainService } from "../blockchain/blockchain.service";
import type {
  AnnouncementRecord,
  HexString,
} from "../blockchain/blockchain.types";
import type { IngestionQueue } from "../jobs/ingestion.queue";
import type { AnnouncementsRepository } from "./announcements.repository";

export interface ListAnnouncementsInput {
  limit: number;
  cursor?: string;
}

export interface CreateAnnouncementInput {
  title: string;
  body: string;
  groupIds: string[];
  category?: string;
  chainTxHash?: HexString;
}

export class AnnouncementsService {
  public constructor(
    private readonly repository: AnnouncementsRepository,
    private readonly blockchainService: BlockchainService,
    private readonly ingestionQueue?: IngestionQueue,
  ) {}

  public async listForPrincipal(
    principal: AuthPrincipal,
    input: ListAnnouncementsInput,
  ): Promise<AnnouncementRecord[]> {
    const groupIds = principal.groups.map((group) => group.id);
    const records = await this.repository.list({ ...input, groupIds });
    return this.blockchainService.filterByEntitledGroups(
      records,
      principal.groups,
    );
  }

  public async getForPrincipal(
    principal: AuthPrincipal,
    id: string,
  ): Promise<AnnouncementRecord> {
    const record = await this.repository.getById(id);

    if (
      !record ||
      !this.blockchainService.canAccessGroupIds(
        record.groupIds,
        principal.groups,
      )
    ) {
      throw notFound("Announcement not found.");
    }

    return record;
  }

  public async create(
    principal: AuthPrincipal,
    input: CreateAnnouncementInput,
  ): Promise<AnnouncementRecord> {
    const canPublish = principal.roles.some((role) =>
      ["admin", "professor", "announcements:write"].includes(role.id),
    );
    if (!canPublish) {
      throw forbidden(
        "Professor or admin role is required to publish announcements.",
      );
    }

    const now = new Date().toISOString();
    const contentHash = createHash("sha256")
      .update(`${input.title}\n${input.body}`)
      .digest("hex");
    const category = input.category ?? "general";

    if (this.blockchainService.requiresTransactionProof("announcement")) {
      if (!input.chainTxHash) {
        throw badRequest(
          "A browser wallet transaction hash is required in contract mode.",
        );
      }
      if (input.groupIds.length > 1) {
        throw badRequest("Contract announcements support one target group.");
      }

      const proof =
        await this.blockchainService.verifyAnnouncementPublication({
          transactionHash: input.chainTxHash,
          publisherAddress: principal.walletAddress,
          contentHash: sha256Bytes32(`${input.title}\n${input.body}`),
          category: encodeTextToBytes32(category),
          targetGroup: encodeTextToBytes32(input.groupIds[0]),
        });
      const record: AnnouncementRecord = {
        id: proof.announcementId,
        title: input.title,
        body: input.body,
        groupIds: proof.groupIds,
        authorAddress: proof.publisherAddress,
        createdAt: proof.publishedAt,
        updatedAt: now,
        contractReference: proof.contractReference,
        metadata: {
          category,
          contentHash: `sha256:${proof.contentHash.replace(/^0x/, "")}`,
          sourceOfTruth: "contracts/AnnouncementLog.sol",
          transactionHash: proof.transactionHash,
          onChainId: proof.announcementId,
        },
      };
      const created = await this.repository.create(record);
      await this.ingestionQueue?.enqueueAnnouncement(created);
      return created;
    }

    const record: AnnouncementRecord = {
      id: randomUUID(),
      title: input.title,
      body: input.body,
      groupIds: input.groupIds,
      authorAddress: principal.walletAddress,
      createdAt: now,
      updatedAt: now,
      contractReference: `demo:AnnouncementPublished:${contentHash}`,
      metadata: {
        category,
        contentHash: `sha256:${contentHash}`,
        sourceOfTruth: "contracts/AnnouncementLog.sol",
      },
    };

    const created = await this.repository.create(record);
    await this.ingestionQueue?.enqueueAnnouncement(created);
    return created;
  }
}

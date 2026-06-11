import { createHash, randomUUID } from "node:crypto";
import { badRequest, forbidden, notFound } from "../../shared/http/errors";
import type { AuthPrincipal } from "../auth/auth.types";
import { encodeTextToBytes32, normalizeSha256Bytes32 } from "../blockchain/bytes32";
import type { BlockchainService } from "../blockchain/blockchain.service";
import type { DocumentRecord, HexString } from "../blockchain/blockchain.types";
import type { IngestionQueue } from "../jobs/ingestion.queue";
import type { ContentStorage } from "../storage/content-storage";
import type { DocumentsRepository } from "./documents.repository";

export interface ListDocumentsInput {
  limit: number;
  cursor?: string;
}

export interface RegisterDocumentInput {
  title: string;
  description?: string;
  groupIds: string[];
  contentUri?: string;
  checksum?: string;
  contentBase64?: string;
  mimeType?: string;
  extractedText?: string;
  chainTxHash?: HexString;
}

export interface VerifyDocumentInput {
  documentId?: string;
  checksum?: string;
  contentBase64?: string;
}

export class DocumentsService {
  public constructor(
    private readonly repository: DocumentsRepository,
    private readonly blockchainService: BlockchainService,
    private readonly contentStorage?: ContentStorage,
    private readonly ingestionQueue?: IngestionQueue,
  ) {}

  public async listForPrincipal(
    principal: AuthPrincipal,
    input: ListDocumentsInput,
  ): Promise<DocumentRecord[]> {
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
  ): Promise<DocumentRecord> {
    const record = await this.repository.getById(id);

    if (
      !record ||
      !this.blockchainService.canAccessGroupIds(
        record.groupIds,
        principal.groups,
      )
    ) {
      throw notFound("Document not found.");
    }

    return record;
  }

  public async register(
    principal: AuthPrincipal,
    input: RegisterDocumentInput,
  ): Promise<DocumentRecord> {
    const canRegister = principal.roles.some((role) =>
      ["admin", "professor", "documents:write"].includes(role.id),
    );
    if (!canRegister) {
      throw forbidden(
        "Professor or admin role is required to register documents.",
      );
    }

    const stored = input.contentBase64
      ? await this.storeBase64Content(input.contentBase64, input.mimeType)
      : undefined;
    const extractedText =
      input.extractedText ??
      extractTextFromBuffer(
        input.contentBase64
          ? Buffer.from(input.contentBase64, "base64")
          : undefined,
        input.mimeType,
      );
    const checksum = normalizeChecksum(
      input.checksum ?? stored?.checksum ?? hashText(input.title),
    );
    const now = new Date().toISOString();

    if (this.blockchainService.requiresTransactionProof("document")) {
      if (!input.chainTxHash) {
        throw badRequest(
          "A browser wallet transaction hash is required in contract mode.",
        );
      }
      if (input.groupIds.length > 1) {
        throw badRequest("Contract documents support one target group.");
      }

      const proof = await this.blockchainService.verifyDocumentRegistration({
        transactionHash: input.chainTxHash,
        publisherAddress: principal.walletAddress,
        fileHash: normalizeSha256Bytes32(checksum),
        fileName: input.title,
        targetGroup: encodeTextToBytes32(input.groupIds[0]),
      });
      const record: DocumentRecord = {
        id: proof.documentId,
        title: input.title,
        description: input.description,
        groupIds: proof.groupIds,
        contentUri: input.contentUri ?? stored?.contentUri,
        checksum: `sha256:${proof.fileHash.replace(/^0x/, "")}`,
        mimeType: input.mimeType ?? "application/octet-stream",
        publisherAddress: proof.publisherAddress,
        createdAt: proof.registeredAt,
        updatedAt: now,
        contractReference: proof.contractReference,
        metadata: {
          sourceOfTruth: "contracts/DocumentRegistry.sol",
          storageDriver: stored ? "local" : undefined,
          byteLength: stored?.byteLength,
          extractedText,
          transactionHash: proof.transactionHash,
          onChainId: proof.documentId,
          fileName: proof.fileName,
          metadataURI: proof.metadataURI,
        },
      };
      const created = await this.repository.create(record);
      await this.ingestionQueue?.enqueueDocument(created);
      return created;
    }

    const record: DocumentRecord = {
      id: randomUUID(),
      title: input.title,
      description: input.description,
      groupIds: input.groupIds,
      contentUri: input.contentUri ?? stored?.contentUri,
      checksum,
      mimeType: input.mimeType ?? "application/octet-stream",
      publisherAddress: principal.walletAddress,
      createdAt: now,
      updatedAt: now,
      contractReference: `demo:DocumentRegistered:${checksum}`,
      metadata: {
        sourceOfTruth: "contracts/DocumentRegistry.sol",
        storageDriver: stored ? "local" : undefined,
        byteLength: stored?.byteLength,
        extractedText,
      },
    };

    const created = await this.repository.create(record);
    await this.ingestionQueue?.enqueueDocument(created);
    return created;
  }

  public async verify(input: VerifyDocumentInput) {
    const checksum = normalizeChecksum(
      input.checksum ??
        (input.contentBase64 ? hashBase64(input.contentBase64) : ""),
    );

    if (
      this.blockchainService.requiresTransactionProof("document") &&
      input.documentId &&
      checksum
    ) {
      const contractVerification = await this.blockchainService.verifyDocument({
        documentId: input.documentId,
        checksum,
      });
      if (contractVerification.status !== "unknown") {
        return contractVerification;
      }
    }

    const record = input.documentId
      ? await this.repository.getById(input.documentId)
      : await this.repository.getByChecksum(checksum);

    if (!record) {
      return {
        documentId: input.documentId,
        checksum,
        isValid: false,
        status: "unknown" as const,
        reason: "No registered document matched this proof.",
      };
    }

    return {
      documentId: record.id,
      checksum,
      isValid: record.checksum === checksum,
      status:
        record.checksum === checksum
          ? ("valid" as const)
          : ("invalid" as const),
      contractReference: record.contractReference,
    };
  }

  public async registerUpload(
    principal: AuthPrincipal,
    input: Omit<RegisterDocumentInput, "contentBase64"> & {
      buffer: Buffer;
      originalName?: string;
    },
  ): Promise<DocumentRecord> {
    if (!this.contentStorage) {
      throw new Error("Content storage is not configured.");
    }

    const stored = await this.contentStorage.putBuffer({
      buffer: input.buffer,
      mimeType: input.mimeType,
      filename: input.originalName,
    });

    return this.register(principal, {
      title: input.title,
      description: input.description,
      groupIds: input.groupIds,
      contentUri: stored.contentUri,
      checksum: stored.checksum,
      mimeType: input.mimeType,
      extractedText: extractTextFromBuffer(input.buffer, input.mimeType),
    });
  }

  private async storeBase64Content(
    value: string,
    mimeType?: string,
  ): Promise<{ checksum: string; contentUri: string; byteLength: number }> {
    if (!this.contentStorage) {
      return {
        checksum: hashBase64(value),
        contentUri: "",
        byteLength: Buffer.from(value, "base64").byteLength,
      };
    }

    return this.contentStorage.putBuffer({
      buffer: Buffer.from(value, "base64"),
      mimeType,
    });
  }
}

const hashBase64 = (value: string): string => {
  const buffer = Buffer.from(value, "base64");
  return `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
};

const hashText = (value: string): string =>
  `sha256:${createHash("sha256").update(value).digest("hex")}`;

const normalizeChecksum = (value: string): string => {
  if (!value) {
    return `sha256:${createHash("sha256").update("").digest("hex")}`;
  }

  return value.startsWith("sha256:")
    ? value
    : `sha256:${value.replace(/^0x/, "")}`;
};

const extractTextFromBuffer = (
  buffer: Buffer | undefined,
  mimeType: string | undefined,
): string | undefined => {
  if (!buffer || !mimeType?.startsWith("text/")) {
    return undefined;
  }

  return buffer.toString("utf8").slice(0, 200_000);
};

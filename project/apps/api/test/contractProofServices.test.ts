import { describe, expect, it } from "vitest";
import { AnnouncementsService } from "../src/modules/announcements/announcements.service";
import { InMemoryAnnouncementsRepository } from "../src/modules/announcements/announcements.repository";
import { AcknowledgmentsService } from "../src/modules/acknowledgments/acknowledgments.service";
import { DocumentsService } from "../src/modules/documents/documents.service";
import { InMemoryDocumentsRepository } from "../src/modules/documents/documents.repository";
import type { AuthPrincipal } from "../src/modules/auth/auth.types";
import type { BlockchainService } from "../src/modules/blockchain/blockchain.service";

const walletAddress = "0x0000000000000000000000000000000000000001";
const txHash = `0x${"a".repeat(64)}` as const;

const principal: AuthPrincipal = {
  walletAddress,
  groups: [{ id: "MF1", name: "MF1" }],
  roles: [
    { id: "professor", name: "Professor" },
    { id: "announcements:write", name: "Publish announcements" },
    { id: "documents:write", name: "Register documents" },
  ],
  resolvedAt: new Date(0).toISOString(),
};

const contractModeBlockchain = {
  requiresTransactionProof: () => true,
  verifyAnnouncementPublication: async () => ({
    announcementId: "12",
    publisherAddress: walletAddress,
    groupIds: ["MF1"],
    contentHash:
      "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    category:
      "0x6578616d00000000000000000000000000000000000000000000000000000000",
    publishedAt: new Date(1000).toISOString(),
    transactionHash: txHash,
    contractReference: "AnnouncementLog:tx:0",
  }),
  verifyDocumentRegistration: async () => ({
    documentId: "5",
    publisherAddress: walletAddress,
    groupIds: ["MF1"],
    fileHash:
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    fileName: "Exercise sheet",
    registeredAt: new Date(1000).toISOString(),
    transactionHash: txHash,
    contractReference: "DocumentRegistry:tx:0",
  }),
  recordAcknowledgment: async () => ({
    id: "ack",
    walletAddress,
    subjectType: "announcement",
    subjectId: "12",
    acknowledgedAt: new Date(1000).toISOString(),
    transactionHash: txHash,
    contractReference: "AcknowledgmentLog:tx:0",
  }),
} as unknown as BlockchainService;

describe("contract proof services", () => {
  it("requires and stores verified announcement transaction proofs", async () => {
    const service = new AnnouncementsService(
      new InMemoryAnnouncementsRepository(),
      contractModeBlockchain,
    );

    await expect(
      service.create(principal, {
        title: "Exam",
        body: "Friday at 10",
        groupIds: ["MF1"],
        category: "exam",
      }),
    ).rejects.toThrow(/transaction hash/i);

    const announcement = await service.create(principal, {
      title: "Exam",
      body: "Friday at 10",
      groupIds: ["MF1"],
      category: "exam",
      chainTxHash: txHash,
    });

    expect(announcement.id).toBe("12");
    expect(announcement.contractReference).toBe("AnnouncementLog:tx:0");
    expect(announcement.metadata?.transactionHash).toBe(txHash);
  });

  it("requires and stores verified document transaction proofs", async () => {
    const service = new DocumentsService(
      new InMemoryDocumentsRepository(),
      contractModeBlockchain,
    );

    await expect(
      service.register(principal, {
        title: "Exercise sheet",
        groupIds: ["MF1"],
        checksum:
          "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      }),
    ).rejects.toThrow(/transaction hash/i);

    const document = await service.register(principal, {
      title: "Exercise sheet",
      groupIds: ["MF1"],
      checksum:
        "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      chainTxHash: txHash,
    });

    expect(document.id).toBe("5");
    expect(document.contractReference).toBe("DocumentRegistry:tx:0");
    expect(document.metadata?.transactionHash).toBe(txHash);
  });

  it("requires acknowledgment transaction proofs in contract mode", async () => {
    const service = new AcknowledgmentsService(contractModeBlockchain);

    await expect(
      service.acknowledgeAnnouncement(principal, "12"),
    ).rejects.toThrow(/transaction hash/i);

    const acknowledgment = await service.acknowledgeAnnouncement(
      principal,
      "12",
      txHash,
    );

    expect(acknowledgment.subjectId).toBe("12");
    expect(acknowledgment.transactionHash).toBe(txHash);
  });
});

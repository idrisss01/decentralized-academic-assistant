import { randomUUID } from "node:crypto";
import type {
  AcknowledgmentRecord,
  BlockchainGateway,
  BlockchainTransactionReference,
  BlockchainWriteSubject,
  ContractIntegrationStatus,
  DocumentVerificationRequest,
  DocumentVerificationResult,
  GroupMembershipInput,
  GroupRecord,
  ListAcknowledgmentsInput,
  ListAnnouncementsInput,
  ListDocumentsInput,
  RoleRecord,
  WalletAddress,
  AnnouncementRecord,
  DocumentRecord,
  RecordAcknowledgmentInput,
  VerifyAcknowledgmentInput,
  VerifyAnnouncementPublicationInput,
  VerifyDocumentRegistrationInput,
  VerifyGroupAssignmentInput,
} from "./blockchain.types";

const demoGroups: GroupRecord[] = [
  { id: "MF1", name: "MF1", description: "Master Finance group 1" },
  { id: "MF2", name: "MF2", description: "Master Finance group 2" },
];

const demoRoles: RoleRecord[] = [
  { id: "student", name: "Student" },
  { id: "professor", name: "Professor" },
  { id: "admin", name: "Admin" },
  { id: "announcements:write", name: "Publish announcements" },
  { id: "documents:write", name: "Register documents" },
];

export class DemoBlockchainGateway implements BlockchainGateway {
  private readonly acknowledgments = new Map<string, AcknowledgmentRecord>();

  public getIntegrationStatus(): ContractIntegrationStatus {
    return {
      rpcConfigured: false,
      chainId: 31337,
      abiWired: false,
      contracts: {
        roleManager: { configured: false },
        announcementLog: { configured: false },
        documentRegistry: { configured: false },
        acknowledgmentLog: { configured: false },
      },
    };
  }

  public requiresTransactionProof(_subject: BlockchainWriteSubject): boolean {
    return false;
  }

  public async getWalletGroups(
    _walletAddress: WalletAddress,
  ): Promise<GroupRecord[]> {
    return [demoGroups[0] as GroupRecord];
  }

  public async getWalletRoles(
    _walletAddress: WalletAddress,
  ): Promise<RoleRecord[]> {
    return demoRoles;
  }

  public async listGroups(): Promise<GroupRecord[]> {
    return demoGroups;
  }

  public async listRoles(): Promise<RoleRecord[]> {
    return demoRoles;
  }

  public async listAnnouncements(
    _input: ListAnnouncementsInput,
  ): Promise<AnnouncementRecord[]> {
    return [];
  }

  public async getAnnouncement(
    _id: string,
  ): Promise<AnnouncementRecord | null> {
    return null;
  }

  public async listDocuments(
    _input: ListDocumentsInput,
  ): Promise<DocumentRecord[]> {
    return [];
  }

  public async getDocument(_id: string): Promise<DocumentRecord | null> {
    return null;
  }

  public async listAcknowledgments(
    input: ListAcknowledgmentsInput,
  ): Promise<AcknowledgmentRecord[]> {
    return [...this.acknowledgments.values()].filter((record) => {
      return (
        record.walletAddress.toLowerCase() ===
          input.walletAddress.toLowerCase() &&
        (input.subjectType === undefined ||
          record.subjectType === input.subjectType) &&
        (input.subjectId === undefined || record.subjectId === input.subjectId)
      );
    });
  }

  public async recordAcknowledgment(
    input: RecordAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    const key = `${input.walletAddress.toLowerCase()}:${input.subjectType}:${input.subjectId}`;
    const existing = this.acknowledgments.get(key);
    if (existing) {
      return existing;
    }

    const record: AcknowledgmentRecord = {
      id: randomUUID(),
      walletAddress: input.walletAddress,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      acknowledgedAt: new Date().toISOString(),
      transactionHash: `0x${"1".repeat(64)}`,
      contractReference: "demo:AcknowledgmentLog",
    };
    this.acknowledgments.set(key, record);
    return record;
  }

  public async verifyAnnouncementPublication(
    input: VerifyAnnouncementPublicationInput,
  ) {
    return {
      announcementId: randomUUID(),
      publisherAddress: input.publisherAddress,
      groupIds: [],
      contentHash: input.contentHash,
      category: input.category,
      publishedAt: new Date().toISOString(),
      transactionHash: input.transactionHash,
      contractReference: "demo:AnnouncementPublished",
    };
  }

  public async verifyDocumentRegistration(
    input: VerifyDocumentRegistrationInput,
  ) {
    return {
      documentId: randomUUID(),
      publisherAddress: input.publisherAddress,
      groupIds: [],
      fileHash: input.fileHash,
      fileName: input.fileName,
      registeredAt: new Date().toISOString(),
      transactionHash: input.transactionHash,
      contractReference: "demo:DocumentRegistered",
    };
  }

  public async verifyAcknowledgment(
    input: VerifyAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    return this.recordAcknowledgment({
      walletAddress: input.walletAddress,
      subjectType: "announcement",
      subjectId: input.announcementId,
      chainTxHash: input.transactionHash,
    });
  }

  public async verifyGroupAssignment(
    input: VerifyGroupAssignmentInput,
  ): Promise<BlockchainTransactionReference> {
    return {
      transactionHash: input.transactionHash,
      status: "submitted",
      contractReference: "demo:RoleManager.GroupAssigned",
    };
  }

  public async verifyDocument(
    input: DocumentVerificationRequest,
  ): Promise<DocumentVerificationResult> {
    return {
      documentId: input.documentId,
      checksum: input.checksum,
      isValid: false,
      status: "unknown",
      reason:
        "Use /api/documents/verify for repository-backed demo verification.",
    };
  }

  public async addGroupMember(
    _input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference> {
    return {
      status: "not_wired",
      contractReference: "demo:RoleManager.assignGroup",
    };
  }

  public async removeGroupMember(
    _input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference> {
    return {
      status: "not_wired",
      contractReference: "demo:RoleManager.revokeManagedRole",
    };
  }
}

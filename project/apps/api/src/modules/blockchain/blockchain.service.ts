import type {
  AcknowledgmentRecord,
  AnnouncementPublicationProof,
  BlockchainGateway,
  BlockchainTransactionReference,
  BlockchainWriteSubject,
  ContractIntegrationStatus,
  DocumentRegistrationProof,
  DocumentVerificationRequest,
  DocumentVerificationResult,
  GroupId,
  GroupMembershipInput,
  GroupRecord,
  ListAcknowledgmentsInput,
  ListAnnouncementsInput,
  ListDocumentsInput,
  RoleId,
  RoleRecord,
  WalletAddress,
  WalletEntitlements,
  AnnouncementRecord,
  DocumentRecord,
  RecordAcknowledgmentInput,
  VerifyAcknowledgmentInput,
  VerifyAnnouncementPublicationInput,
  VerifyDocumentRegistrationInput,
  VerifyGroupAssignmentInput,
} from "./blockchain.types";

export class BlockchainService {
  public constructor(private readonly gateway: BlockchainGateway) {}

  public getIntegrationStatus(): ContractIntegrationStatus {
    return this.gateway.getIntegrationStatus();
  }

  public requiresTransactionProof(subject: BlockchainWriteSubject): boolean {
    return this.gateway.requiresTransactionProof(subject);
  }

  public async getWalletEntitlements(
    walletAddress: WalletAddress,
  ): Promise<WalletEntitlements> {
    const [groups, roles] = await Promise.all([
      this.gateway.getWalletGroups(walletAddress),
      this.gateway.getWalletRoles(walletAddress),
    ]);

    return {
      walletAddress,
      groups,
      roles,
      resolvedAt: new Date().toISOString(),
    };
  }

  public async listGroups(): Promise<GroupRecord[]> {
    return this.gateway.listGroups();
  }

  public async listRoles(): Promise<RoleRecord[]> {
    return this.gateway.listRoles();
  }

  public async listAnnouncements(
    input: ListAnnouncementsInput,
  ): Promise<AnnouncementRecord[]> {
    return this.gateway.listAnnouncements(input);
  }

  public async getAnnouncement(id: string): Promise<AnnouncementRecord | null> {
    return this.gateway.getAnnouncement(id);
  }

  public async listDocuments(
    input: ListDocumentsInput,
  ): Promise<DocumentRecord[]> {
    return this.gateway.listDocuments(input);
  }

  public async getDocument(id: string): Promise<DocumentRecord | null> {
    return this.gateway.getDocument(id);
  }

  public async listAcknowledgments(
    input: ListAcknowledgmentsInput,
  ): Promise<AcknowledgmentRecord[]> {
    return this.gateway.listAcknowledgments(input);
  }

  public async recordAcknowledgment(
    input: RecordAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    return this.gateway.recordAcknowledgment(input);
  }

  public async verifyDocument(
    input: DocumentVerificationRequest,
  ): Promise<DocumentVerificationResult> {
    return this.gateway.verifyDocument(input);
  }

  public async verifyAnnouncementPublication(
    input: VerifyAnnouncementPublicationInput,
  ): Promise<AnnouncementPublicationProof> {
    return this.gateway.verifyAnnouncementPublication(input);
  }

  public async verifyDocumentRegistration(
    input: VerifyDocumentRegistrationInput,
  ): Promise<DocumentRegistrationProof> {
    return this.gateway.verifyDocumentRegistration(input);
  }

  public async verifyAcknowledgment(
    input: VerifyAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    return this.gateway.verifyAcknowledgment(input);
  }

  public async verifyGroupAssignment(
    input: VerifyGroupAssignmentInput,
  ): Promise<BlockchainTransactionReference> {
    return this.gateway.verifyGroupAssignment(input);
  }

  public async addGroupMember(input: GroupMembershipInput) {
    return this.gateway.addGroupMember(input);
  }

  public async removeGroupMember(input: GroupMembershipInput) {
    return this.gateway.removeGroupMember(input);
  }

  public hasRole(entitlements: WalletEntitlements, roleId: RoleId): boolean {
    return entitlements.roles.some((role) => role.id === roleId);
  }

  public filterByEntitledGroups<T extends { groupIds: GroupId[] }>(
    records: T[],
    entitledGroups: GroupRecord[],
  ): T[] {
    const allowed = new Set(entitledGroups.map((group) => group.id));
    return records.filter(
      (record) =>
        record.groupIds.length === 0 ||
        record.groupIds.some((groupId) => allowed.has(groupId)),
    );
  }

  public canAccessGroupIds(
    requiredGroupIds: GroupId[],
    entitledGroups: GroupRecord[],
  ): boolean {
    if (requiredGroupIds.length === 0) {
      return true;
    }

    const allowed = new Set(entitledGroups.map((group) => group.id));
    return requiredGroupIds.some((groupId) => allowed.has(groupId));
  }
}

export type WalletAddress = `0x${string}`;
export type HexString = `0x${string}`;
export type GroupId = string;
export type RoleId = string;

export interface GroupRecord {
  id: GroupId;
  name: string;
  description?: string;
  contractReference?: string;
}

export interface RoleRecord {
  id: RoleId;
  name: string;
  description?: string;
  contractReference?: string;
}

export interface WalletEntitlements {
  walletAddress: WalletAddress;
  groups: GroupRecord[];
  roles: RoleRecord[];
  resolvedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  groupIds: GroupId[];
  authorAddress?: WalletAddress;
  createdAt: string;
  updatedAt?: string;
  contractReference?: string;
  metadata?: Record<string, unknown>;
}

export interface DocumentRecord {
  id: string;
  title: string;
  description?: string;
  groupIds: GroupId[];
  contentUri?: string;
  checksum?: HexString | string;
  mimeType?: string;
  publisherAddress?: WalletAddress;
  createdAt: string;
  updatedAt?: string;
  contractReference?: string;
  metadata?: Record<string, unknown>;
}

export type AcknowledgmentSubjectType = "announcement" | "document";

export interface AcknowledgmentRecord {
  id: string;
  walletAddress: WalletAddress;
  subjectType: AcknowledgmentSubjectType;
  subjectId: string;
  acknowledgedAt: string;
  transactionHash?: HexString;
  contractReference?: string;
}

export interface DocumentVerificationRequest {
  documentId?: string;
  checksum?: string;
  contentUri?: string;
}

export interface DocumentVerificationResult {
  documentId?: string;
  checksum?: string;
  isValid: boolean;
  status: "valid" | "invalid" | "unknown";
  reason?: string;
  contractReference?: string;
}

export type BlockchainWriteSubject =
  | "announcement"
  | "document"
  | "acknowledgment"
  | "group";

export interface BlockchainTransactionReference {
  transactionHash?: HexString;
  status: "submitted" | "pending_signature" | "not_wired";
  contractReference?: string;
}

export interface ListAnnouncementsInput {
  groupIds: GroupId[];
  limit: number;
  cursor?: string;
}

export interface ListDocumentsInput {
  groupIds: GroupId[];
  limit: number;
  cursor?: string;
}

export interface ListAcknowledgmentsInput {
  walletAddress: WalletAddress;
  subjectType?: AcknowledgmentSubjectType;
  subjectId?: string;
}

export interface RecordAcknowledgmentInput {
  walletAddress: WalletAddress;
  subjectType: AcknowledgmentSubjectType;
  subjectId: string;
  chainTxHash?: HexString;
}

export interface GroupMembershipInput {
  groupId: GroupId;
  walletAddress: WalletAddress;
  chainTxHash?: HexString;
}

export interface VerifyAnnouncementPublicationInput {
  transactionHash: HexString;
  publisherAddress: WalletAddress;
  contentHash: HexString;
  category: HexString;
  targetGroup: HexString;
}

export interface AnnouncementPublicationProof {
  announcementId: string;
  publisherAddress: WalletAddress;
  groupIds: GroupId[];
  contentHash: HexString;
  category: HexString;
  publishedAt: string;
  transactionHash: HexString;
  contractReference: string;
}

export interface VerifyDocumentRegistrationInput {
  transactionHash: HexString;
  publisherAddress: WalletAddress;
  fileHash: HexString;
  fileName: string;
  targetGroup: HexString;
}

export interface DocumentRegistrationProof {
  documentId: string;
  publisherAddress: WalletAddress;
  groupIds: GroupId[];
  fileHash: HexString;
  fileName: string;
  metadataURI?: string;
  registeredAt: string;
  transactionHash: HexString;
  contractReference: string;
}

export interface VerifyAcknowledgmentInput {
  transactionHash: HexString;
  walletAddress: WalletAddress;
  announcementId: string;
}

export interface VerifyGroupAssignmentInput {
  transactionHash: HexString;
  walletAddress: WalletAddress;
  groupId: GroupId;
}

export interface ContractIntegrationStatus {
  rpcConfigured: boolean;
  chainId?: number;
  abiWired: boolean;
  contracts: Record<string, { address?: WalletAddress; configured: boolean }>;
}

export interface BlockchainGateway {
  getIntegrationStatus(): ContractIntegrationStatus;
  requiresTransactionProof(subject: BlockchainWriteSubject): boolean;
  getWalletGroups(walletAddress: WalletAddress): Promise<GroupRecord[]>;
  getWalletRoles(walletAddress: WalletAddress): Promise<RoleRecord[]>;
  listGroups(): Promise<GroupRecord[]>;
  listRoles(): Promise<RoleRecord[]>;
  listAnnouncements(
    input: ListAnnouncementsInput,
  ): Promise<AnnouncementRecord[]>;
  getAnnouncement(id: string): Promise<AnnouncementRecord | null>;
  listDocuments(input: ListDocumentsInput): Promise<DocumentRecord[]>;
  getDocument(id: string): Promise<DocumentRecord | null>;
  listAcknowledgments(
    input: ListAcknowledgmentsInput,
  ): Promise<AcknowledgmentRecord[]>;
  recordAcknowledgment(
    input: RecordAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord>;
  verifyDocument(
    input: DocumentVerificationRequest,
  ): Promise<DocumentVerificationResult>;
  verifyAnnouncementPublication(
    input: VerifyAnnouncementPublicationInput,
  ): Promise<AnnouncementPublicationProof>;
  verifyDocumentRegistration(
    input: VerifyDocumentRegistrationInput,
  ): Promise<DocumentRegistrationProof>;
  verifyAcknowledgment(
    input: VerifyAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord>;
  verifyGroupAssignment(
    input: VerifyGroupAssignmentInput,
  ): Promise<BlockchainTransactionReference>;
  addGroupMember(
    input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference>;
  removeGroupMember(
    input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference>;
}

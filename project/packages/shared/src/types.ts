import type {
  ChainEventName,
  DocumentIndexState,
  DocumentVisibility,
  PermissionAction,
  PermissionSubjectKind,
  RoleName,
  StorageKind,
  SupportedChainId,
} from "./constants.js";

export type Brand<TValue, TBrand extends string> = TValue & {
  readonly __brand: TBrand;
};

export type HexAddress = Brand<string, "HexAddress">;
export type HexTxHash = Brand<string, "HexTxHash">;
export type ContentHash = Brand<string, "ContentHash">;
export type DocumentId = Brand<string, "DocumentId">;
export type ChunkId = Brand<string, "ChunkId">;
export type CourseId = Brand<string, "CourseId">;
export type InstitutionId = Brand<string, "InstitutionId">;
export type GrantId = Brand<string, "GrantId">;
export type AuditId = Brand<string, "AuditId">;
export type IsoTimestamp = Brand<string, "IsoTimestamp">;

export interface ChainReference {
  readonly chainId: SupportedChainId | number;
  readonly contractAddress: HexAddress;
  readonly blockNumber?: number;
  readonly transactionHash?: HexTxHash;
  readonly logIndex?: number;
}

export interface ChainEventReference extends ChainReference {
  readonly eventName: ChainEventName;
}

export interface StoragePointer {
  readonly kind: StorageKind;
  readonly uri: string;
  readonly contentHash: ContentHash;
  readonly byteLength?: number;
}

export interface PermissionSubject {
  readonly kind: PermissionSubjectKind;
  readonly id: DocumentId | CourseId | InstitutionId | "global";
}

export interface PermissionGrant {
  readonly grantId: GrantId;
  readonly granteeAddress: HexAddress;
  readonly actions: readonly PermissionAction[];
  readonly subject: PermissionSubject;
  readonly issuedBy: HexAddress;
  readonly validFrom?: IsoTimestamp;
  readonly validUntil?: IsoTimestamp;
  readonly revokedAt?: IsoTimestamp;
  readonly chainRef: ChainReference;
}

export interface WalletAuthChallenge {
  readonly address: HexAddress;
  readonly chainId: SupportedChainId | number;
  readonly domain: string;
  readonly nonce: string;
  readonly statement: string;
  readonly uri?: string;
  readonly issuedAt: IsoTimestamp;
  readonly expiresAt: IsoTimestamp;
}

export interface WalletSessionClaims {
  readonly subject: string;
  readonly address: HexAddress;
  readonly chainId: SupportedChainId | number;
  readonly roles: readonly RoleName[];
  readonly issuedAt: IsoTimestamp;
  readonly expiresAt: IsoTimestamp;
  readonly grants?: readonly PermissionGrant[];
}

export interface DocumentAccessPolicy {
  readonly visibility: DocumentVisibility;
  readonly ownerAddress: HexAddress;
  readonly courseIds?: readonly CourseId[];
  readonly institutionId?: InstitutionId;
  readonly grants?: readonly PermissionGrant[];
}

export interface AcademicDocument {
  readonly documentId: DocumentId;
  readonly title: string;
  readonly abstract?: string;
  readonly authors: readonly string[];
  readonly tags?: readonly string[];
  readonly version: number;
  readonly ownerAddress: HexAddress;
  readonly visibility: DocumentVisibility;
  readonly storage: StoragePointer;
  readonly metadataHash?: ContentHash;
  readonly chainRef: ChainReference;
  readonly indexState: DocumentIndexState;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
}

export interface DocumentChunk {
  readonly chunkId: ChunkId;
  readonly documentId: DocumentId;
  readonly contentHash: ContentHash;
  readonly indexVersion: number;
  readonly ordinal: number;
  readonly text: string;
  readonly tokenCount?: number;
  readonly chainRef: ChainReference;
}

export interface PermissionSnapshot {
  readonly requesterAddress: HexAddress;
  readonly chainId: SupportedChainId | number;
  readonly requiredAction: PermissionAction;
  readonly allowedDocumentIds: readonly DocumentId[];
  readonly allowedCourseIds?: readonly CourseId[];
  readonly evaluatedAt: IsoTimestamp;
  readonly blockNumber?: number;
}

export interface RagQueryRequest {
  readonly requesterAddress: HexAddress;
  readonly chainId: SupportedChainId | number;
  readonly query: string;
  readonly topK?: number;
  readonly documentIds?: readonly DocumentId[];
  readonly courseIds?: readonly CourseId[];
}

export interface RagCitation {
  readonly documentId: DocumentId;
  readonly chunkId: ChunkId;
  readonly title: string;
  readonly excerpt: string;
  readonly contentHash: ContentHash;
  readonly chainRef: ChainReference;
}

export interface RagQueryResponse {
  readonly answer: string;
  readonly citations: readonly RagCitation[];
  readonly permissionSnapshot: PermissionSnapshot;
  readonly auditId: AuditId;
  readonly model?: string;
}

export interface IndexingJob {
  readonly documentId: DocumentId;
  readonly contentHash: ContentHash;
  readonly storage: StoragePointer;
  readonly reason:
    | "created"
    | "versioned"
    | "permission-changed"
    | "manual-rebuild";
  readonly chainRef: ChainEventReference;
}

export const PROJECT_NAME = "Decentralised Academic Assistant" as const;

export const CONTRACTS_ARE_SOURCE_OF_TRUTH = true as const;

export const SUPPORTED_CHAIN_IDS = [31337, 11155111] as const;

export const ROLE_NAMES = [
  "student",
  "instructor",
  "researcher",
  "admin",
  "indexer",
  "auditor",
] as const;

export const DOCUMENT_VISIBILITIES = [
  "private",
  "course",
  "institution",
  "public",
] as const;

export const PERMISSION_ACTIONS = [
  "document.read",
  "document.write",
  "document.admin",
  "corpus.query",
  "grant.manage",
  "index.rebuild",
] as const;

export const PERMISSION_SUBJECT_KINDS = [
  "document",
  "course",
  "institution",
  "corpus",
] as const;

export const STORAGE_KINDS = [
  "ipfs",
  "object-store",
  "https",
  "chain-event",
] as const;

export const DOCUMENT_INDEX_STATES = [
  "unindexed",
  "pending",
  "indexed",
  "stale",
  "revoked",
  "failed",
] as const;

export const CHAIN_EVENT_NAMES = [
  "DocumentRegistered",
  "DocumentVersionAdded",
  "PermissionGranted",
  "PermissionRevoked",
  "RoleAssigned",
  "RoleRevoked",
] as const;

export const AUTH_LIMITS = {
  nonceTtlSeconds: 300,
  sessionTtlSeconds: 86400,
  maxClockSkewSeconds: 60,
  minNonceLength: 16,
} as const;

export const DOCUMENT_LIMITS = {
  maxTitleLength: 180,
  maxAbstractLength: 2000,
  maxAuthors: 32,
  maxTags: 32,
  maxTagLength: 48,
  maxCourseIds: 32,
} as const;

export const RAG_LIMITS = {
  defaultTopK: 6,
  maxTopK: 20,
  maxQueryLength: 4000,
  maxCitationExcerptLength: 800,
  maxRetrievedChunks: 50,
} as const;

export const ERROR_CODES = {
  AUTH_CHALLENGE_EXPIRED: "AUTH_CHALLENGE_EXPIRED",
  AUTH_CHALLENGE_REPLAYED: "AUTH_CHALLENGE_REPLAYED",
  AUTH_SIGNATURE_INVALID: "AUTH_SIGNATURE_INVALID",
  CONTRACT_STATE_REQUIRED: "CONTRACT_STATE_REQUIRED",
  CONTENT_HASH_MISMATCH: "CONTENT_HASH_MISMATCH",
  DOCUMENT_NOT_INDEXED: "DOCUMENT_NOT_INDEXED",
  PERMISSION_DENIED: "PERMISSION_DENIED",
  RAG_NO_AUTHORISED_CONTEXT: "RAG_NO_AUTHORISED_CONTEXT",
  VALIDATION_FAILED: "VALIDATION_FAILED",
} as const;

export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];
export type RoleName = (typeof ROLE_NAMES)[number];
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];
export type PermissionSubjectKind = (typeof PERMISSION_SUBJECT_KINDS)[number];
export type StorageKind = (typeof STORAGE_KINDS)[number];
export type DocumentIndexState = (typeof DOCUMENT_INDEX_STATES)[number];
export type ChainEventName = (typeof CHAIN_EVENT_NAMES)[number];
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

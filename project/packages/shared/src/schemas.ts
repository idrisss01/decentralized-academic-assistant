import {
  AUTH_LIMITS,
  DOCUMENT_INDEX_STATES,
  DOCUMENT_LIMITS,
  DOCUMENT_VISIBILITIES,
  ERROR_CODES,
  PERMISSION_ACTIONS,
  PERMISSION_SUBJECT_KINDS,
  RAG_LIMITS,
  STORAGE_KINDS,
} from "./constants.js";
import type {
  AcademicDocument,
  ChainReference,
  ContentHash,
  CourseId,
  DocumentId,
  HexAddress,
  HexTxHash,
  PermissionGrant,
  PermissionSubject,
  RagCitation,
  RagQueryRequest,
  RagQueryResponse,
  StoragePointer,
  WalletAuthChallenge,
} from "./types.js";

export interface ValidationIssue {
  readonly path: readonly string[];
  readonly message: string;
}

export type ValidationResult<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly issues: readonly ValidationIssue[] };

export interface Schema<T> {
  readonly name: string;
  readonly parse: (input: unknown) => T;
  readonly safeParse: (input: unknown) => ValidationResult<T>;
  readonly is: (input: unknown) => input is T;
}

export class DaaValidationError extends Error {
  readonly code = ERROR_CODES.VALIDATION_FAILED;
  readonly issues: readonly ValidationIssue[];

  constructor(issues: readonly ValidationIssue[]) {
    super(
      issues
        .map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
        .join("; "),
    );
    this.name = "DaaValidationError";
    this.issues = issues;
  }
}

const HEX_ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;
const HEX_TX_HASH_PATTERN = /^0x[a-fA-F0-9]{64}$/;
const CONTENT_HASH_PATTERN =
  /^(sha256:[a-fA-F0-9]{64}|ipfs:\/\/[A-Za-z0-9._-]+|b[a-z2-7]{20,})$/;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:._-]{1,127}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function makeSchema<T>(
  name: string,
  parser: (input: unknown, path: readonly string[]) => T,
): Schema<T> {
  const schema: Schema<T> = {
    name,
    parse(input) {
      return parser(input, []);
    },
    safeParse(input) {
      try {
        return { success: true, data: parser(input, []) };
      } catch (error) {
        if (error instanceof DaaValidationError) {
          return { success: false, issues: error.issues };
        }

        return {
          success: false,
          issues: [
            {
              path: [],
              message:
                error instanceof Error
                  ? error.message
                  : "Unknown validation error",
            },
          ],
        };
      }
    },
    is(input): input is T {
      return schema.safeParse(input).success;
    },
  };

  return schema;
}

function fail(path: readonly string[], message: string): never {
  throw new DaaValidationError([{ path, message }]);
}

function asRecord(
  input: unknown,
  path: readonly string[],
): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    fail(path, "Expected object");
  }

  return input as Record<string, unknown>;
}

function asString(
  input: unknown,
  path: readonly string[],
  options: { min?: number; max?: number } = {},
): string {
  if (typeof input !== "string") {
    fail(path, "Expected string");
  }

  const min = options.min ?? 1;
  if (input.length < min) {
    fail(path, `Expected at least ${min} characters`);
  }

  if (options.max !== undefined && input.length > options.max) {
    fail(path, `Expected at most ${options.max} characters`);
  }

  return input;
}

function asOptionalString(
  input: unknown,
  path: readonly string[],
  options: { min?: number; max?: number } = {},
): string | undefined {
  return input === undefined ? undefined : asString(input, path, options);
}

function asNumber(
  input: unknown,
  path: readonly string[],
  options: { integer?: boolean; min?: number; max?: number } = {},
): number {
  if (typeof input !== "number" || Number.isNaN(input)) {
    fail(path, "Expected number");
  }

  if (options.integer === true && !Number.isInteger(input)) {
    fail(path, "Expected integer");
  }

  if (options.min !== undefined && input < options.min) {
    fail(path, `Expected number greater than or equal to ${options.min}`);
  }

  if (options.max !== undefined && input > options.max) {
    fail(path, `Expected number less than or equal to ${options.max}`);
  }

  return input;
}

function asOptionalNumber(
  input: unknown,
  path: readonly string[],
  options: { integer?: boolean; min?: number; max?: number } = {},
): number | undefined {
  return input === undefined ? undefined : asNumber(input, path, options);
}

function optionalProperty<TKey extends string, TValue>(
  key: TKey,
  value: TValue | undefined,
): { readonly [K in TKey]?: TValue } {
  return value === undefined
    ? {}
    : ({ [key]: value } as { readonly [K in TKey]?: TValue });
}

function asEnum<const TValues extends readonly string[]>(
  input: unknown,
  values: TValues,
  path: readonly string[],
): TValues[number] {
  const value = asString(input, path);
  if (!(values as readonly string[]).includes(value)) {
    fail(path, `Expected one of: ${values.join(", ")}`);
  }

  return value;
}

function asArray<T>(
  input: unknown,
  path: readonly string[],
  parser: (item: unknown, path: readonly string[]) => T,
  options: { max?: number } = {},
): readonly T[] {
  if (!Array.isArray(input)) {
    fail(path, "Expected array");
  }

  if (options.max !== undefined && input.length > options.max) {
    fail(path, `Expected at most ${options.max} items`);
  }

  return input.map((item, index) => parser(item, [...path, String(index)]));
}

function asOptionalArray<T>(
  input: unknown,
  path: readonly string[],
  parser: (item: unknown, path: readonly string[]) => T,
  options: { max?: number } = {},
): readonly T[] | undefined {
  return input === undefined
    ? undefined
    : asArray(input, path, parser, options);
}

function asPattern(
  input: unknown,
  path: readonly string[],
  pattern: RegExp,
  label: string,
): string {
  const value = asString(input, path);
  if (!pattern.test(value)) {
    fail(path, `Expected ${label}`);
  }

  return value;
}

function asIsoTimestamp(input: unknown, path: readonly string[]) {
  return asPattern(
    input,
    path,
    ISO_TIMESTAMP_PATTERN,
    "ISO-8601 UTC timestamp",
  );
}

function asDocumentId(input: unknown, path: readonly string[]) {
  return asPattern(input, path, ID_PATTERN, "stable document ID") as DocumentId;
}

export const HexAddressSchema = makeSchema<HexAddress>(
  "HexAddress",
  (input, path) => {
    return asPattern(
      input,
      path,
      HEX_ADDRESS_PATTERN,
      "20-byte hex address",
    ) as HexAddress;
  },
);

export const HexTxHashSchema = makeSchema<HexTxHash>(
  "HexTxHash",
  (input, path) => {
    return asPattern(
      input,
      path,
      HEX_TX_HASH_PATTERN,
      "32-byte transaction hash",
    ) as HexTxHash;
  },
);

export const ContentHashSchema = makeSchema<ContentHash>(
  "ContentHash",
  (input, path) => {
    return asPattern(
      input,
      path,
      CONTENT_HASH_PATTERN,
      "content hash",
    ) as ContentHash;
  },
);

export const ChainReferenceSchema = makeSchema<ChainReference>(
  "ChainReference",
  (input, path) => {
    const record = asRecord(input, path);
    const blockNumber = asOptionalNumber(
      record.blockNumber,
      [...path, "blockNumber"],
      { integer: true, min: 0 },
    );
    const transactionHash =
      record.transactionHash === undefined
        ? undefined
        : HexTxHashSchema.parse(record.transactionHash);
    const logIndex = asOptionalNumber(record.logIndex, [...path, "logIndex"], {
      integer: true,
      min: 0,
    });

    return {
      chainId: asNumber(record.chainId, [...path, "chainId"], {
        integer: true,
        min: 1,
      }),
      contractAddress: HexAddressSchema.parse(record.contractAddress),
      ...optionalProperty("blockNumber", blockNumber),
      ...optionalProperty("transactionHash", transactionHash),
      ...optionalProperty("logIndex", logIndex),
    };
  },
);

export const StoragePointerSchema = makeSchema<StoragePointer>(
  "StoragePointer",
  (input, path) => {
    const record = asRecord(input, path);
    const byteLength = asOptionalNumber(
      record.byteLength,
      [...path, "byteLength"],
      { integer: true, min: 0 },
    );

    return {
      kind: asEnum(record.kind, STORAGE_KINDS, [...path, "kind"]),
      uri: asString(record.uri, [...path, "uri"], { max: 2048 }),
      contentHash: ContentHashSchema.parse(record.contentHash),
      ...optionalProperty("byteLength", byteLength),
    };
  },
);

export const PermissionSubjectSchema = makeSchema<PermissionSubject>(
  "PermissionSubject",
  (input, path) => {
    const record = asRecord(input, path);
    const kind = asEnum(record.kind, PERMISSION_SUBJECT_KINDS, [
      ...path,
      "kind",
    ]);
    const id =
      kind === "corpus" && record.id === "global"
        ? "global"
        : asPattern(
            record.id,
            [...path, "id"],
            ID_PATTERN,
            "permission subject ID",
          );

    return { kind, id } as PermissionSubject;
  },
);

export const PermissionGrantSchema = makeSchema<PermissionGrant>(
  "PermissionGrant",
  (input, path) => {
    const record = asRecord(input, path);
    const validFrom =
      record.validFrom === undefined
        ? undefined
        : (asIsoTimestamp(record.validFrom, [
            ...path,
            "validFrom",
          ]) as PermissionGrant["validFrom"]);
    const validUntil =
      record.validUntil === undefined
        ? undefined
        : (asIsoTimestamp(record.validUntil, [
            ...path,
            "validUntil",
          ]) as PermissionGrant["validUntil"]);
    const revokedAt =
      record.revokedAt === undefined
        ? undefined
        : (asIsoTimestamp(record.revokedAt, [
            ...path,
            "revokedAt",
          ]) as PermissionGrant["revokedAt"]);

    return {
      grantId: asPattern(
        record.grantId,
        [...path, "grantId"],
        ID_PATTERN,
        "grant ID",
      ) as PermissionGrant["grantId"],
      granteeAddress: HexAddressSchema.parse(record.granteeAddress),
      actions: asArray(
        record.actions,
        [...path, "actions"],
        (item, itemPath) => asEnum(item, PERMISSION_ACTIONS, itemPath),
        { max: PERMISSION_ACTIONS.length },
      ),
      subject: PermissionSubjectSchema.parse(record.subject),
      issuedBy: HexAddressSchema.parse(record.issuedBy),
      ...optionalProperty("validFrom", validFrom),
      ...optionalProperty("validUntil", validUntil),
      ...optionalProperty("revokedAt", revokedAt),
      chainRef: ChainReferenceSchema.parse(record.chainRef),
    };
  },
);

export const WalletAuthChallengeSchema = makeSchema<WalletAuthChallenge>(
  "WalletAuthChallenge",
  (input, path) => {
    const record = asRecord(input, path);
    const uri = asOptionalString(record.uri, [...path, "uri"], { max: 2048 });

    return {
      address: HexAddressSchema.parse(record.address),
      chainId: asNumber(record.chainId, [...path, "chainId"], {
        integer: true,
        min: 1,
      }),
      domain: asString(record.domain, [...path, "domain"], { max: 255 }),
      nonce: asString(record.nonce, [...path, "nonce"], {
        min: AUTH_LIMITS.minNonceLength,
        max: 256,
      }),
      statement: asString(record.statement, [...path, "statement"], {
        max: 512,
      }),
      ...optionalProperty("uri", uri),
      issuedAt: asIsoTimestamp(record.issuedAt, [
        ...path,
        "issuedAt",
      ]) as WalletAuthChallenge["issuedAt"],
      expiresAt: asIsoTimestamp(record.expiresAt, [
        ...path,
        "expiresAt",
      ]) as WalletAuthChallenge["expiresAt"],
    };
  },
);

export const AcademicDocumentSchema = makeSchema<AcademicDocument>(
  "AcademicDocument",
  (input, path) => {
    const record = asRecord(input, path);
    const abstract = asOptionalString(record.abstract, [...path, "abstract"], {
      max: DOCUMENT_LIMITS.maxAbstractLength,
    });
    const tags = asOptionalArray(
      record.tags,
      [...path, "tags"],
      (item, itemPath) =>
        asString(item, itemPath, { max: DOCUMENT_LIMITS.maxTagLength }),
      { max: DOCUMENT_LIMITS.maxTags },
    );
    const metadataHash =
      record.metadataHash === undefined
        ? undefined
        : ContentHashSchema.parse(record.metadataHash);

    return {
      documentId: asDocumentId(record.documentId, [...path, "documentId"]),
      title: asString(record.title, [...path, "title"], {
        max: DOCUMENT_LIMITS.maxTitleLength,
      }),
      ...optionalProperty("abstract", abstract),
      authors: asArray(
        record.authors,
        [...path, "authors"],
        (item, itemPath) => asString(item, itemPath, { max: 160 }),
        { max: DOCUMENT_LIMITS.maxAuthors },
      ),
      ...optionalProperty("tags", tags),
      version: asNumber(record.version, [...path, "version"], {
        integer: true,
        min: 1,
      }),
      ownerAddress: HexAddressSchema.parse(record.ownerAddress),
      visibility: asEnum(record.visibility, DOCUMENT_VISIBILITIES, [
        ...path,
        "visibility",
      ]),
      storage: StoragePointerSchema.parse(record.storage),
      ...optionalProperty("metadataHash", metadataHash),
      chainRef: ChainReferenceSchema.parse(record.chainRef),
      indexState: asEnum(record.indexState, DOCUMENT_INDEX_STATES, [
        ...path,
        "indexState",
      ]),
      createdAt: asIsoTimestamp(record.createdAt, [
        ...path,
        "createdAt",
      ]) as AcademicDocument["createdAt"],
      updatedAt: asIsoTimestamp(record.updatedAt, [
        ...path,
        "updatedAt",
      ]) as AcademicDocument["updatedAt"],
    };
  },
);

export const RagCitationSchema = makeSchema<RagCitation>(
  "RagCitation",
  (input, path) => {
    const record = asRecord(input, path);

    return {
      documentId: asDocumentId(record.documentId, [...path, "documentId"]),
      chunkId: asPattern(
        record.chunkId,
        [...path, "chunkId"],
        ID_PATTERN,
        "chunk ID",
      ) as RagCitation["chunkId"],
      title: asString(record.title, [...path, "title"], {
        max: DOCUMENT_LIMITS.maxTitleLength,
      }),
      excerpt: asString(record.excerpt, [...path, "excerpt"], {
        max: RAG_LIMITS.maxCitationExcerptLength,
      }),
      contentHash: ContentHashSchema.parse(record.contentHash),
      chainRef: ChainReferenceSchema.parse(record.chainRef),
    };
  },
);

export const RagQueryRequestSchema = makeSchema<RagQueryRequest>(
  "RagQueryRequest",
  (input, path) => {
    const record = asRecord(input, path);
    const topK = asOptionalNumber(record.topK, [...path, "topK"], {
      integer: true,
      min: 1,
    });
    const documentIds = asOptionalArray(
      record.documentIds,
      [...path, "documentIds"],
      asDocumentId,
    );
    const courseIds = asOptionalArray(
      record.courseIds,
      [...path, "courseIds"],
      (item, itemPath) =>
        asPattern(item, itemPath, ID_PATTERN, "course ID") as CourseId,
    );

    return {
      requesterAddress: HexAddressSchema.parse(record.requesterAddress),
      chainId: asNumber(record.chainId, [...path, "chainId"], {
        integer: true,
        min: 1,
      }),
      query: asString(record.query, [...path, "query"], {
        max: RAG_LIMITS.maxQueryLength,
      }),
      ...optionalProperty("topK", topK),
      ...optionalProperty("documentIds", documentIds),
      ...optionalProperty("courseIds", courseIds),
    };
  },
);

export const RagQueryResponseSchema = makeSchema<RagQueryResponse>(
  "RagQueryResponse",
  (input, path) => {
    const record = asRecord(input, path);
    const permissionSnapshot = asRecord(record.permissionSnapshot, [
      ...path,
      "permissionSnapshot",
    ]);
    const allowedCourseIds = asOptionalArray(
      permissionSnapshot.allowedCourseIds,
      [...path, "permissionSnapshot", "allowedCourseIds"],
      (item, itemPath) =>
        asPattern(item, itemPath, ID_PATTERN, "course ID") as CourseId,
    );
    const blockNumber = asOptionalNumber(
      permissionSnapshot.blockNumber,
      [...path, "permissionSnapshot", "blockNumber"],
      {
        integer: true,
        min: 0,
      },
    );
    const model = asOptionalString(record.model, [...path, "model"], {
      max: 160,
    });

    return {
      answer: asString(record.answer, [...path, "answer"]),
      citations: asArray(
        record.citations,
        [...path, "citations"],
        (item) => RagCitationSchema.parse(item),
        {
          max: RAG_LIMITS.maxRetrievedChunks,
        },
      ),
      permissionSnapshot: {
        requesterAddress: HexAddressSchema.parse(
          permissionSnapshot.requesterAddress,
        ),
        chainId: asNumber(
          permissionSnapshot.chainId,
          [...path, "permissionSnapshot", "chainId"],
          {
            integer: true,
            min: 1,
          },
        ),
        requiredAction: asEnum(
          permissionSnapshot.requiredAction,
          PERMISSION_ACTIONS,
          [...path, "permissionSnapshot", "requiredAction"],
        ),
        allowedDocumentIds: asArray(
          permissionSnapshot.allowedDocumentIds,
          [...path, "permissionSnapshot", "allowedDocumentIds"],
          asDocumentId,
        ),
        ...optionalProperty("allowedCourseIds", allowedCourseIds),
        evaluatedAt: asIsoTimestamp(permissionSnapshot.evaluatedAt, [
          ...path,
          "permissionSnapshot",
          "evaluatedAt",
        ]) as RagQueryResponse["permissionSnapshot"]["evaluatedAt"],
        ...optionalProperty("blockNumber", blockNumber),
      },
      auditId: asPattern(
        record.auditId,
        [...path, "auditId"],
        ID_PATTERN,
        "audit ID",
      ) as RagQueryResponse["auditId"],
      ...optionalProperty("model", model),
    };
  },
);

export const SharedSchemas = {
  AcademicDocument: AcademicDocumentSchema,
  ChainReference: ChainReferenceSchema,
  ContentHash: ContentHashSchema,
  HexAddress: HexAddressSchema,
  HexTxHash: HexTxHashSchema,
  PermissionGrant: PermissionGrantSchema,
  PermissionSubject: PermissionSubjectSchema,
  RagCitation: RagCitationSchema,
  RagQueryRequest: RagQueryRequestSchema,
  RagQueryResponse: RagQueryResponseSchema,
  StoragePointer: StoragePointerSchema,
  WalletAuthChallenge: WalletAuthChallengeSchema,
} as const;

export const SharedValidationPatterns = {
  contentHash: CONTENT_HASH_PATTERN,
  hexAddress: HEX_ADDRESS_PATTERN,
  hexTxHash: HEX_TX_HASH_PATTERN,
  id: ID_PATTERN,
  isoTimestamp: ISO_TIMESTAMP_PATTERN,
} as const;

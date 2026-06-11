# Decentralised Academic Assistant Architecture

Last updated: 2026-04-27

## Scope

The Decentralised Academic Assistant helps authenticated academic users discover, cite, and reason over permitted academic material. The system is decentralised where authority matters: smart contracts record identities, documents, ownership, grants, revocations, and canonical content hashes. Off-chain services provide indexing, retrieval, model orchestration, and user experience, but they do not become sources of truth.

This document defines module boundaries, trust assumptions, data flow, deployment shape, and accepted architecture decisions. It is binding for changes under `contracts/`, `apps/api`, `apps/web`, `packages/shared`, `docs`, and `infra`.

## System Principles

1. `contracts/` are the source of truth for wallet roles, academic groups, announcement hashes, document hashes, and acknowledgments.
2. Databases, caches, search indexes, and vector stores are derived indexes. They may be rebuilt from contracts and content storage.
3. Wallet ownership is the primary authentication factor. Web sessions are derived from verified wallet signatures and expire independently.
4. Retrieval augmented generation is permission-aware. A document or chunk cannot be retrieved unless the requester has current read permission.
5. Model output is advisory. Answers must preserve citations to authorised source chunks and must not update canonical state.
6. Frontend checks are usability hints only. Server-side and contract-aware checks enforce all sensitive access.
7. Every off-chain record that depends on chain state must carry enough chain reference metadata to be audited and invalidated.

## Context Diagram

```mermaid
flowchart LR
  User[Wallet holder<br/>student, instructor, researcher, admin]
  Web[apps/web<br/>browser client]
  API[apps/api<br/>auth, RAG, indexing API]
  Contracts[contracts<br/>canonical state]
  Worker[Indexing worker<br/>chain and document ingestion]
  DB[(Relational DB<br/>derived metadata cache)]
  Vector[(Vector store<br/>permission-filtered chunks)]
  Storage[(Content storage<br/>IPFS or object store)]
  LLM[LLM provider<br/>generation only]

  User --> Web
  Web --> API
  Web -. wallet signature .-> User
  API --> Contracts
  API --> DB
  API --> Vector
  API --> Storage
  API --> LLM
  Worker --> Contracts
  Worker --> Storage
  Worker --> DB
  Worker --> Vector
```

## Module Boundaries

| Module            | Owns                                                                                                                                  | May depend on                                                                             | Must not own                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `contracts/`      | Authoritative role/group registry, announcement log, document hash registry, acknowledgment log, event schema, canonical hashes       | Solidity libraries, contract tests, deployment scripts                                    | RAG logic, web sessions, model prompts, mutable off-chain indexes        |
| `apps/api`        | Wallet challenge verification, session minting, contract reads, permission-aware RAG orchestration, index invalidation, API responses | `contracts/` ABIs/types, `packages/shared`, DB/vector/object storage clients, LLM clients | Canonical ownership or permission state that conflicts with contracts    |
| `apps/web`        | User flows, wallet connection, document discovery UI, citations UI, session handling                                                  | `packages/shared`, generated contract ABIs, API client                                    | Sensitive permission enforcement, private keys, canonical document state |
| `packages/shared` | Cross-app TypeScript domain types, constants, validation helpers, error codes                                                         | TypeScript standard library only unless an ADR approves a dependency                      | Contract execution, DB access, browser-only code, API-only code          |
| `docs`            | Architecture, ADRs, operating rules, module contracts                                                                                 | Source files as references                                                                | Runtime behaviour                                                        |
| `infra`           | Deployment wiring, networks, secrets references, observability, storage provisioning                                                  | Built artifacts, environment definitions                                                  | Application business logic                                               |

### Dependency Rules

```mermaid
flowchart TD
  Shared[packages/shared]
  Contracts[contracts]
  API[apps/api]
  Web[apps/web]
  Infra[infra]
  Docs[docs]

  API --> Shared
  Web --> Shared
  API --> Contracts
  Web --> Contracts
  Infra --> API
  Infra --> Web
  Infra --> Contracts
  Docs -. describes .-> Shared
  Docs -. describes .-> Contracts
  Docs -. describes .-> API
  Docs -. describes .-> Web
```

`packages/shared` must remain dependency-light and platform-neutral. If a type is only useful to the API or only useful to the browser, it belongs in that app until another module needs it.

## Contract Model

The on-chain model is intentionally small and auditable:

| Contract                | Responsibility                                                                                                            | Critical events                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `RoleManager.sol`       | Assigns professor, student, auditor, and admin roles; maps students to academic groups                                    | `ManagedRoleAssigned`, `ManagedRoleRevoked`, `GroupAssigned` |
| `AnnouncementLog.sol`   | Publishes immutable announcement content hashes with category, target group, publisher, timestamp, and metadata URI       | `AnnouncementPublished`                                      |
| `DocumentRegistry.sol`  | Registers document SHA-256 hashes, filenames, target groups, publisher, timestamp, and metadata URI                       | `DocumentRegistered`                                         |
| `AcknowledgmentLog.sol` | Records a student's signed proof of awareness for an announcement, enforcing target-group access and duplicate protection | `Acknowledged`                                               |

`bytes32(0)` is the global group target. Any concrete class section such as `MF1` or `MF2` should be encoded as `bytes32` consistently by deployment scripts, backend adapters, and frontend transaction builders.

## Trust Model

| Boundary           | Trusted source                                                       | Untrusted or derived data                                       | Enforcement                                                                      |
| ------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Identity           | Wallet signature over an issued nonce and expected domain            | Claimed address, browser local storage, request headers         | API verifies signature, nonce, expiry, chain ID, and replay status               |
| Roles and groups   | Contract state and contract events confirmed at configured finality  | DB role cache, vector metadata, frontend route guards           | API resolves permissions from contract-aware cache and invalidates on events     |
| Document integrity | Contract document ID, owner, content hash, version, revocation state | Uploaded filename, MIME type, extracted text, embeddings        | Ingestion verifies content hash before indexing and stores chain references      |
| Retrieval          | Permission filter evaluated before vector search response is used    | Vector nearest neighbours, stale chunks, LLM-selected citations | API intersects vector candidates with permitted document/chunk set               |
| Generation         | None. LLM is not authoritative                                       | Answer text, summaries, inferred claims                         | API returns citations and audit metadata; no model output writes canonical state |
| Storage            | Content hash anchored on-chain                                       | Object storage metadata, CDN cache, database row                | Hash verification on ingest and on suspicious cache misses                       |

## Data Flow

### 1. Wallet Session

```mermaid
sequenceDiagram
  participant W as apps/web
  participant A as apps/api
  participant C as contracts
  participant U as Wallet

  W->>A: Request auth challenge for address and chain
  A->>A: Create nonce with domain, chain, expiry
  A-->>W: Challenge
  W->>U: Sign challenge
  U-->>W: Signature
  W->>A: Submit challenge and signature
  A->>A: Verify signature, nonce, replay, expiry
  A->>C: Read roles and group membership
  C-->>A: Authoritative state
  A-->>W: Short-lived session claims
```

### 2. Announcement And Document Registration

```mermaid
sequenceDiagram
  participant Owner as Owner wallet
  participant Web as apps/web
  participant API as apps/api
  participant S as Content storage
  participant C as contracts
  participant I as Indexing worker
  participant V as Vector store
  participant DB as DB cache

  Owner->>Web: Select announcement or document
  Web->>API: Submit metadata and file proof
  API->>S: Store immutable object when file bytes are uploaded
  S-->>API: Content URI and hash
  Web->>C: Publish announcement or register document hash
  C-->>Web: Transaction receipt and event
  I->>C: Consume announcement/document events
  I->>S: Fetch content by URI
  I->>I: Verify hash, extract text, chunk, embed
  I->>DB: Upsert derived metadata with chain reference
  I->>V: Upsert chunks with permission metadata
```

### 3. Permission-Aware RAG Query

```mermaid
sequenceDiagram
  participant Web as apps/web
  participant API as apps/api
  participant C as contracts
  participant DB as DB cache
  participant V as Vector store
  participant L as LLM

  Web->>API: Ask question with session
  API->>API: Verify session and requested scope
  API->>C: Resolve current role and group when cache is stale
  API->>DB: Build authorised document/chunk filter
  API->>V: Search with permission filter
  V-->>API: Candidate chunks
  API->>API: Re-check candidates against permission snapshot
  API->>L: Prompt with authorised chunks only
  L-->>API: Draft answer
  API-->>Web: Answer, citations, permission snapshot, audit ID
```

### 4. Role Or Group Change

1. A role or group assignment changes in `RoleManager`.
2. Contract events trigger API/worker invalidation.
3. DB rows and vector metadata are updated or tombstoned.
4. RAG requests made after the change block must not retrieve newly unauthorized material.
5. If caches are stale or event processing lags, the API must fall back to a direct contract read before returning sensitive data.

## Deployment Model

```mermaid
flowchart TB
  subgraph Client
    Browser[Static web app]
    Wallet[Wallet extension]
  end

  subgraph Edge
    CDN[CDN or static host]
    Gateway[API gateway / TLS]
  end

  subgraph App
    API[API service]
    Worker[Indexing worker]
    Queue[Job queue]
  end

  subgraph Data
    Postgres[(Postgres metadata cache)]
    Vector[(Vector database)]
    Object[(Object storage / IPFS pinning)]
  end

  subgraph Chain
    Contracts[Academic contracts]
    RPC[RPC provider]
  end

  Browser --> CDN
  Browser --> Gateway
  Browser --> Wallet
  Gateway --> API
  API --> RPC
  API --> Postgres
  API --> Vector
  API --> Object
  API --> Queue
  Worker --> Queue
  Worker --> RPC
  Worker --> Postgres
  Worker --> Vector
  Worker --> Object
  RPC --> Contracts
```

### Runtime Components

| Component       | Scaling unit                          | State                                                 | Recovery rule                                                       |
| --------------- | ------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------- |
| Web app         | Static artifact                       | No trusted state                                      | Redeploy from build artifact                                        |
| API             | Stateless replicas                    | Sessions, nonces, and audit records in shared storage | Recreate from env and DB; revalidate chain-dependent cache          |
| Indexing worker | Horizontal workers by queue partition | Derived DB/vector writes                              | Replay contract events and document jobs                            |
| DB cache        | Managed relational database           | Derived metadata, nonces, sessions, audit logs        | Rebuild metadata from contracts; preserve audit logs by backup      |
| Vector store    | Managed vector index                  | Derived embeddings and chunk metadata                 | Rebuild from verified content and chain events                      |
| Content storage | Immutable blobs                       | Document bytes keyed by hash/URI                      | Restore from pinned content or backup; verify against contract hash |
| Contracts       | Network deployment                    | Canonical state                                       | Upgrade only through documented governance/migration                |

## ADRs

### ADR-001: Contracts Are The Source Of Truth

Status: Accepted

Context: The system handles ownership, document registration, academic access grants, and revocations across multiple applications. If each service stores its own authority, permission drift becomes likely and auditability becomes weak.

Decision: Smart contracts under `contracts/` are the canonical system of record for document IDs, owners, content hashes, roles, grants, revocations, and relevant events. Off-chain services can cache this state, but every cached record must be traceable to chain ID, contract address, block number, transaction hash, or event log index when available.

Consequences:

- API and worker code must tolerate stale or missing cache rows by reading contract state.
- DB and vector indexes must be rebuildable from contract events plus verified content storage.
- Contract migrations must include an indexing and compatibility plan before deployment.

### ADR-002: Wallet Authentication

Status: Accepted

Context: Academic users need a portable identity mechanism that can authorise contract interactions and off-chain API requests without passwords becoming another authority system.

Decision: Authentication starts with wallet ownership. The API issues nonce-based challenges bound to domain, chain ID, address, issued time, and expiry. The user signs the challenge in the browser. The API verifies the signature and mints a short-lived session containing derived claims. Roles and grants remain contract-derived.

Consequences:

- Sessions are convenience credentials, not canonical identity records.
- Nonces must be single-use and expire quickly.
- Changing wallet, chain, or domain requires a new challenge.
- Private keys never enter API, web, shared package, logs, or tests.

### ADR-003: RAG Permission Filtering

Status: Accepted

Context: Retrieval can leak sensitive academic material even when the final answer omits the original text. Filtering after generation is too late.

Decision: RAG retrieval must apply permission filters before candidate chunks are sent to the model. The API builds a permission snapshot from contract state or a contract-synchronised cache, searches only permitted chunks, then re-checks returned candidates before prompting the LLM.

Consequences:

- Vector metadata must include document ID, owner, policy scope, grant references, content hash, and index version.
- Revoked or expired grants must invalidate affected chunks before they can appear in new answers.
- Citations must point to authorised documents and carry enough metadata for audit.
- The frontend must never call the vector store or LLM provider directly for protected corpora.

### ADR-004: Storage Strategy

Status: Accepted

Context: Storing full academic documents on-chain is expensive and impractical, while storing only mutable URLs off-chain weakens integrity guarantees.

Decision: Store document bytes in immutable content-addressed storage where possible, such as IPFS pinning or object storage with hash-addressed keys. Store canonical content hashes, owners, versions, and policy references on-chain. Store extracted text, chunks, embeddings, and metadata in DB/vector stores as derived indexes.

Consequences:

- Ingestion must verify bytes against the on-chain hash before indexing.
- Updating a document creates a new version/hash rather than mutating the old canonical content.
- DB/vector records must include content hash and index version so they can be invalidated precisely.
- Object storage permissions are defense in depth; contract-aware API checks remain mandatory.

## Architectural Invariants

Other agents must preserve these invariants:

1. Do not make DB rows, vector metadata, browser state, or LLM output authoritative over contract state.
2. Do not expose vector search, raw embeddings, protected object URLs, or model prompts directly to unauthenticated clients.
3. Do not index or retrieve a document until its bytes match the canonical on-chain content hash.
4. Do not answer protected RAG queries without a server-side permission snapshot.
5. Do not persist private keys, wallet signatures beyond their audit need, or reusable auth challenges.
6. Do not add app-specific dependencies to `packages/shared`.
7. Do not allow frontend-only checks to decide access to protected documents.
8. Do not mutate existing document versions in place; create a new version and chain reference.
9. Do not remove audit metadata from chain-derived cache or RAG responses.
10. Do not introduce module imports that make `contracts/` depend on `apps/*` or make `packages/shared` depend on apps.

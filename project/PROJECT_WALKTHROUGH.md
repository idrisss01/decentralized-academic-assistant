# Project Walkthrough

# Decentralised Academic Assistant

This project is a course communication web app with four connected layers:

1. Solidity contracts hold the authoritative academic state.
2. An Express API handles wallet auth, announcements, documents, acknowledgments, RAG, storage, and indexing.
3. A vanilla JavaScript web UI lets students, professors, and admins use the system.
4. PostgreSQL plus pgvector, Redis, local object storage, and optional OpenAI clients provide production-shaped infrastructure.

The practical demo path runs in `BLOCKCHAIN_MODE=demo`, `DATA_STORE=memory`, `QUEUE_DRIVER=inline`, and `LLM_PROVIDER=mock`. That mode is the easiest way to show the app without a paid model key, deployed contracts, Postgres, or Redis.

## High-Level Flow

```text
Browser UI
  |
  | REST API calls with Bearer token
  v
Express API






























  |         |             |
  |         |             +-- RAG indexing and chat
  |         +-- DB/vector/storage caches
  +-- Blockchain gateway
        |
        +-- demo gateway locally
        +-- viem gateway for configured contracts

Solidity contracts are intended to be the source of truth for roles, groups,
announcement hashes, document hashes, and acknowledgment proofs.
```

## How To Run The Web App

### Quick Demo Mode

From the repo root:

```bash
npm install
NODE_ENV=development DATA_STORE=memory QUEUE_DRIVER=inline LLM_PROVIDER=mock INDEXER_ENABLED=false PORT=3001 npm run dev:api
```

In another terminal:

```bash
npm --workspace apps/web exec vite -- --host 0.0.0.0 --port 3002
```

Open:

```text
http://localhost:3002
```

The API health URL is:

```text
http://localhost:3001/api/health
```

During this walkthrough I started the API on `3001` and the web app on `3002`.

### Full Local Stack Shape

The README describes the production-shaped setup:

```bash
npm install
cp .env.example .env
docker compose up -d postgres redis
npx hardhat node
npm run compile
npm run deploy:local
npm run dev:api
npm --workspace apps/api run worker:ingestion
npm --workspace apps/api run worker:indexer
npm run dev:web
```

For grading or demo without model credentials, set `LLM_PROVIDER=mock` and usually `DATA_STORE=memory`, `QUEUE_DRIVER=inline`.

## Step-By-Step Web App Usage

1. Open `http://localhost:3002`.
2. Check the left network card. In demo mode it should say the API is online and the demo gateway is active.
3. Click `Demo session`.
4. The app logs in as wallet `0x0000000000000000000000000000000000000001`, with demo roles and group `MF1`.
5. Stay on `Student`.
6. In `Announcements`, read the seeded `Midterm exam schedule` announcement.
7. Click `Read` on an announcement to record an acknowledgment.
8. In the chat input, ask `When is the midterm?`.
9. The assistant searches only permitted announcement/document chunks for the logged-in wallet group and returns an answer with source context.
10. Click `Professor`.
11. In `New announcement`, enter a title, category, optional target group such as `MF1`, and body text.
12. Click `Publish`.
13. Go back to `Student`, refresh if needed, and the new announcement appears for eligible users.
14. In `Register document`, enter title and description. Optionally choose a file.
15. Click `Register hash`. The browser computes a SHA-256 checksum for the selected file and the API stores a document record.
16. Click `Verify`.
17. Select the same file and optionally provide the document ID returned by the API.
18. Click `Verify` to compare the file checksum with the registered proof.
19. Click `Admin`.
20. `System summary` shows demo groups, demo roles, and blockchain integration status.
21. `Assign group` submits to the blockchain gateway. In demo mode it returns a local demo reference; in contract mode the browser submits the wallet transaction and the API verifies the emitted `GroupAssigned` event.

## API Route Inventory

All routes are mounted under `/api`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | API liveness and blockchain integration status |
| GET | `/health/ready` | Public | Basic readiness response |
| POST | `/auth/nonce` | Public | Create wallet-signing challenge |
| POST | `/auth/verify` | Public | Verify wallet signature and mint JWT session |
| POST | `/auth/dev-session` | Public outside production | Create demo JWT without wallet signature |
| GET | `/auth/me` | Bearer token | Return resolved principal |
| GET | `/announcements` | Bearer token | List announcements filtered by wallet groups |
| POST | `/announcements` | `admin` or `announcements:write` | Publish demo announcement and enqueue RAG indexing |
| GET | `/announcements/:id` | Bearer token | Read one permitted announcement |
| GET | `/documents` | Bearer token | List permitted documents |
| POST | `/documents` | `admin` or `documents:write` | Register a document record/checksum |
| POST | `/documents/upload` | `admin` or `documents:write` | Upload file bytes and register content hash |
| POST | `/documents/verify` | Bearer token | Verify checksum or uploaded proof against records |
| GET | `/documents/:id` | Bearer token | Read one permitted document |
| GET | `/acknowledgments` | Bearer token | List current user's announcement acknowledgments |
| POST | `/acknowledgments/:announcementId` | Bearer token | Acknowledge an announcement |
| POST | `/chat` | Bearer token | Permission-aware RAG answer |
| GET | `/admin/summary` | `admin` | List groups, roles, and blockchain status |
| POST | `/admin/groups/assign` | `admin` | Submit group assignment through gateway |

## File-By-File Analysis

### Root

- `README.md`: Product summary, architecture diagram, setup commands, workspace list, and quality gates.
- `package.json`: Root workspace config. Defines build, API/web dev scripts, Hardhat compile/deploy, tests, lint, and formatting.
- `package-lock.json`: Locked npm dependency graph for the root, API, web, and shared workspaces.
- `docker-compose.yml`: Runs Postgres with pgvector, Redis, API, RAG worker, blockchain indexer, and Nginx-hosted web UI.
- `hardhat.config.ts`: Hardhat 3 config with Solidity `0.8.28`, optimizer enabled, simulated hardhat network, and localhost RPC network.
- `tsconfig.base.json`: Shared strict TypeScript compiler baseline for the repo.
- `.env.example`: Example runtime config. The OpenAI key value was scrubbed during this walkthrough; rotate any key that was previously exposed there.
- `.env`: Local runtime config. It is ignored by git and should not be committed.
- `.gitignore`: Ignores dependencies, builds, coverage, env files, generated artifacts/cache, storage, uploads, and Playwright output.
- `.codex`: Empty local marker/config file.
- `cache/compile-cache.json`: Empty Hardhat compile cache file.

### Contracts And Deployment

- `contracts/RoleManager.sol`: Owns academic roles and student group membership using OpenZeppelin `AccessControl`.
- `contracts/AnnouncementLog.sol`: Professor-only immutable announcement hash log with metadata URI and target group.
- `contracts/DocumentRegistry.sol`: Professor-only document hash registry with file name, metadata URI, target group, and verification.
- `contracts/AcknowledgmentLog.sol`: Student acknowledgment ledger. Checks announcement existence, student role, target group access, and duplicate acknowledgments.
- `scripts/deploy.ts`: Deploys the four contracts in dependency order and prints deployed addresses as JSON.

### Shared Package

- `packages/shared/package.json`: Workspace package metadata and exports for shared constants, schemas, and types.
- `packages/shared/tsconfig.json`: Builds shared TypeScript from `src` to `dist` with declarations and source maps.
- `packages/shared/src/index.ts`: Barrel export for constants, schemas, and types.
- `packages/shared/src/constants.ts`: Shared role names, permission constants, supported chain IDs, limits, storage kinds, index states, and error codes.
- `packages/shared/src/types.ts`: Branded domain types and interfaces for auth, documents, chunks, permissions, citations, RAG requests, and indexing jobs.
- `packages/shared/src/schemas.ts`: Dependency-light validation helpers and schema objects for shared domain types.

### API Workspace

- `apps/api/package.json`: API dependencies and scripts for dev, build, start, typecheck, test, and workers.
- `apps/api/tsconfig.json`: CommonJS API build config targeting `dist`.
- `apps/api/.env.example`: Older/minimal API env example for auth, chain, and RAG defaults.
- `apps/api/.gitignore`: API-local ignore rules for dependencies, build output, env files, and logs.
- `apps/api/migrations/001_init_pgvector.sql`: SQL migration for pgvector, announcements, documents, RAG chunks, and indexer checkpoints.

### API Entrypoints And Composition

- `apps/api/src/config/env.ts`: Parses and validates environment variables with `zod`.
- `apps/api/src/server.ts`: Creates the HTTP server, starts listening, and handles graceful shutdown.
- `apps/api/src/app.ts`: Builds the Express app with Helmet, CORS, JSON parsing, logging, route mounting, and error handling.
- `apps/api/src/dependencies.ts`: Wires repositories, blockchain gateway, auth, services, storage, embeddings, LLM, queues, Redis, Postgres, and indexer.

### API Auth

- `apps/api/src/modules/auth/auth.types.ts`: Auth principal, nonce challenge, stored challenge, and session shapes.
- `apps/api/src/modules/auth/wallet-address.ts`: Validates and checksum-normalizes wallet addresses with `viem`.
- `apps/api/src/modules/auth/nonce.repository.ts`: In-memory and Redis nonce repositories with single-use consume semantics.
- `apps/api/src/modules/auth/auth.service.ts`: Creates wallet challenges, verifies signatures, creates dev sessions, signs JWTs, and resolves roles/groups.
- `apps/api/src/modules/auth/auth.controller.ts`: Request handlers for nonce, verify, dev-session, and me.
- `apps/api/src/modules/auth/auth.middleware.ts`: Bearer token auth middleware and role guard.
- `apps/api/src/modules/auth/auth.routes.ts`: Auth route wiring.

### API Blockchain Layer

- `apps/api/src/modules/blockchain/blockchain.types.ts`: Gateway interfaces and records for roles, groups, announcements, documents, acknowledgments, verification, and transactions.
- `apps/api/src/modules/blockchain/blockchain.service.ts`: Thin service wrapper around the gateway plus group filtering helpers.
- `apps/api/src/modules/blockchain/demo-blockchain.gateway.ts`: Demo gateway with fixed groups, broad roles, in-memory acknowledgments, and local admin transaction references.
- `apps/api/src/modules/blockchain/viem-blockchain.adapter.ts`: Contract-backed gateway for configured contracts. It resolves roles/groups, reads announcement/document/acknowledgment events, verifies document hashes, and validates browser-submitted transaction receipts.

### API Announcements

- `apps/api/src/modules/announcements/announcements.repository.ts`: Announcement repository interface plus contract and in-memory implementations.
- `apps/api/src/modules/announcements/PostgresAnnouncementsRepository.ts`: Actual Postgres announcement repository imported by dependency wiring.
- `apps/api/src/modules/announcements/announcements.service.ts`: Permission checks, announcement creation, content hash metadata, and ingestion enqueueing.
- `apps/api/src/modules/announcements/announcements.controller.ts`: Validation and handlers for list, get, and create.
- `apps/api/src/modules/announcements/announcements.routes.ts`: Announcement route wiring and write-role guard.

### API Documents

- `apps/api/src/modules/documents/documents.repository.ts`: Document repository interface plus contract and in-memory implementations.
- `apps/api/src/modules/documents/PostgresDocumentsRepository.ts`: Actual Postgres document repository imported by dependency wiring.
- `apps/api/src/modules/documents/documents.service.ts`: Register, upload, hash, verify, local storage integration, and RAG ingestion enqueueing.
- `apps/api/src/modules/documents/documents.controller.ts`: Validation and handlers for list, get, register, upload, and verify.
- `apps/api/src/modules/documents/documents.routes.ts`: Document routes, upload middleware, file-size limit, and write-role guards.

### API Acknowledgments, Chat, Admin, Health

- `apps/api/src/modules/acknowledgments/acknowledgments.service.ts`: Records and lists announcement acknowledgments through the blockchain service.
- `apps/api/src/modules/acknowledgments/acknowledgments.controller.ts`: Handlers for acknowledgment creation and listing.
- `apps/api/src/modules/acknowledgments/acknowledgments.routes.ts`: Acknowledgment route wiring.
- `apps/api/src/modules/chat/chat.service.ts`: Embeds query, retrieves permitted RAG chunks, lazily indexes permitted context, and calls the LLM client.
- `apps/api/src/modules/chat/chat.controller.ts`: Validates chat payloads and returns RAG result.
- `apps/api/src/modules/chat/chat.routes.ts`: Chat route wiring.
- `apps/api/src/modules/admin/admin.controller.ts`: Summarizes blockchain status and submits group assignment.
- `apps/api/src/modules/admin/admin.routes.ts`: Admin routes protected by `admin` role.
- `apps/api/src/modules/health/health.routes.ts`: Health and ready endpoints.

### API RAG, Storage, Jobs, Indexer

- `apps/api/src/modules/rag/embedding.client.ts`: OpenAI embedding client and deterministic hash embedding client for mock mode.
- `apps/api/src/modules/rag/llm.client.ts`: OpenAI response client and extractive mock answer client.
- `apps/api/src/modules/rag/rag-index.repository.ts`: In-memory and Postgres pgvector chunk index repositories.
- `apps/api/src/modules/rag/rag-indexing.service.ts`: Chunks announcement/document text, embeds chunks, and upserts to the RAG index.
- `apps/api/src/modules/storage/content-storage.ts`: Local content-addressed file storage by SHA-256 digest.
- `apps/api/src/modules/jobs/ingestion.queue.ts`: Inline and BullMQ ingestion queue implementations.
- `apps/api/src/modules/indexer/blockchain-indexer.ts`: Periodically reads gateway announcements/documents and syncs DB/RAG indexes.
- `apps/api/src/workers/rag-ingestion.worker.ts`: Starts BullMQ RAG worker process.
- `apps/api/src/workers/blockchain-indexer.worker.ts`: Starts blockchain indexer worker process.

### API Shared Infrastructure

- `apps/api/src/shared/cache/redis.ts`: Creates an ioredis client from env.
- `apps/api/src/shared/db/postgres.ts`: Creates a Postgres pool and runs embedded migrations.
- `apps/api/src/shared/db/migrations.ts`: Embedded migration definition matching `001_init_pgvector.sql`.
- `apps/api/src/shared/db/schema.sql`: Standalone schema for pgvector-backed persistence.
- `apps/api/src/shared/http/async-handler.ts`: Express async error wrapper.
- `apps/api/src/shared/http/authenticated-request.ts`: Helper that requires `request.auth`.
- `apps/api/src/shared/http/errors.ts`: Application error class and HTTP error constructors.
- `apps/api/src/shared/http/error-handler.ts`: Converts errors into JSON error envelopes and logs failures.
- `apps/api/src/shared/logging/logger.ts`: Pino logger and HTTP request logger with token/signature redaction.
- `apps/api/src/shared/types/express.d.ts`: Adds `auth` and `id` fields to Express requests.

### Web Workspace

- `apps/web/package.json`: Vite and Playwright scripts for dev, build, preview, and smoke tests.
- `apps/web/index.html`: Single-page app markup with sidebar navigation, student, professor, admin, and verify views.
- `apps/web/src/app.js`: Browser application logic, API client, auth flows, view switching, chat, announcements, document registration, verification, and admin actions.
- `apps/web/src/styles.css`: Full responsive UI styling for the console.
- `apps/web/tests/dapp.smoke.spec.ts`: Playwright smoke tests for demo session, chat, publish, and acknowledgment.
- `apps/web/tests/support/mockWallet.ts`: Mock `window.ethereum` wallet helper for tests.
- `apps/web/test-results/.last-run.json`: Generated Playwright last-run status cache.

### Tests

- `test/contracts/AcademicAssistant.contract.test.ts`: Node test runner contract tests using Hardhat and viem.
- `apps/api/test/academicAssistant.api.test.ts`: Vitest API integration tests against in-memory/demo dependencies.
- `apps/api/test/support/apiHarness.ts`: Helper for env-driven live API tests.
- `test/rag/RagPermissions.test.ts`: Adapter-gated permission tests for RAG isolation and prompt injection resistance.
- `test/rag/support/ragHarness.ts`: Interface and dynamic loader for external RAG test adapters.

### Docs And Infra

- `docs/ARCHITECTURE.md`: Binding architecture document with diagrams, trust model, module boundaries, data flows, runtime components, and ADRs.
- `docs/TEST_PLAN.md`: Test coverage matrix, commands, acceptance gates, and notes.
- `docs/reports/INTEGRATION_MONITOR.md`: Integration readiness checklist and current risk register.
- `infra/api.Dockerfile`: Multi-stage Node build for shared package and API runtime.
- `infra/web.Dockerfile`: Nginx image that serves the static web folder.
- `infra/nginx.web.conf`: Nginx SPA fallback and `/api/` reverse proxy to the API container.

### Generated Hardhat Artifacts

- `artifacts/artifacts.d.ts`: Empty generated root artifact declaration.
- `artifacts/contracts/RoleManager.sol/artifacts.d.ts`: Generated TypeScript artifact declaration for `RoleManager`.
- `artifacts/contracts/RoleManager.sol/RoleManager.json`: ABI and bytecode for `RoleManager`.
- `artifacts/contracts/AnnouncementLog.sol/artifacts.d.ts`: Generated TypeScript artifact declaration for `AnnouncementLog`.
- `artifacts/contracts/AnnouncementLog.sol/AnnouncementLog.json`: ABI and bytecode for `AnnouncementLog`.
- `artifacts/contracts/DocumentRegistry.sol/artifacts.d.ts`: Generated TypeScript artifact declaration for `DocumentRegistry`.
- `artifacts/contracts/DocumentRegistry.sol/DocumentRegistry.json`: ABI and bytecode for `DocumentRegistry`.
- `artifacts/contracts/AcknowledgmentLog.sol/artifacts.d.ts`: Generated TypeScript artifact declaration for `AcknowledgmentLog`.
- `artifacts/contracts/AcknowledgmentLog.sol/AcknowledgmentLog.json`: ABI and bytecode for `AcknowledgmentLog`.
- `artifacts/build-info/solc-0_8_28-f8d63256ee5d11cc31efabd7fa30d607b6668cfc.json`: Solidity compiler input/build metadata.
- `artifacts/build-info/solc-0_8_28-f8d63256ee5d11cc31efabd7fa30d607b6668cfc.output.json`: Empty generated compiler output placeholder.

### Generated Build Output

These files are generated from source and should not be edited directly.

- `apps/api/dist/*`: Compiled JavaScript mirror of `apps/api/src`, including entrypoints, modules, shared infrastructure, and workers.
- `apps/web/dist/index.html`: Production Vite HTML output.
- `apps/web/dist/assets/index-CVt_kXYs.css`: Production bundled CSS.
- `apps/web/dist/assets/index-DbFlXyUk.js`: Production bundled JavaScript.
- `packages/shared/dist/*`: Compiled shared package JavaScript, declarations, and source maps for constants, types, schemas, and index.

### Dependencies

- `node_modules/`: Root workspace dependencies.
- `apps/api/node_modules/`: Workspace dependency link/metadata.
- `apps/web/node_modules/`: Workspace dependency link/metadata.

Dependencies are not manually analyzed file by file because they are third-party installed packages, not project source.

## Validation Run

Commands run during this walkthrough:

```bash
npm test
npm run build
npm run lint
WEB_BASE_URL=http://127.0.0.1:3002 npm --workspace apps/web run test
```

Results:

- `npm test` passed after allowing Hardhat to download compiler metadata.
- Contract tests passed: 5 tests.
- API tests passed: 6 tests.
- Web tests were skipped inside `npm test` because no web URL was set.
- `npm run build` passed for API, web, and shared.
- `npm run lint` passed, but there are no workspace lint scripts.
- Live Playwright smoke with `WEB_BASE_URL` could not launch because the Playwright Chromium binary is missing locally. Install it with `npx playwright install` if you want to run browser smoke tests.

## Important Findings

1. `.env.example` previously contained a real-looking OpenAI API key. I replaced it with an empty placeholder, but the exposed key should still be rotated.
2. `BLOCKCHAIN_MODE=demo` is great for demos, but it is not real contract-backed production behavior.
3. `ViemBlockchainGateway` now performs contract-backed role/group reads, event reads, document verification, and transaction receipt proof checks for browser-wallet writes.
4. The duplicated Postgres repository classes were removed from the generic repository files; the separate `Postgres...Repository.ts` files are now the single Postgres implementations.
5. The current machine uses Node.js `25.8.0`; Hardhat warns this is unsupported. Use Node `22.x` LTS for cleaner grading.
6. The API has validation, auth guards, and contract receipt verification, but production still needs rate limiting, stricter CORS, real secret handling, and operational monitoring.

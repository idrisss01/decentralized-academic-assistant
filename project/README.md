# Decentralised Academic Assistant

A deployable-grade course project that combines Solidity smart contracts, a Node.js/Express API, wallet-based identity, permission-aware RAG, and a vanilla JavaScript DApp for academic communication.

## Architecture

The blockchain is the source of truth for roles, groups, announcements, document hashes, and acknowledgments. The API indexes events and stores searchable metadata, but it never replaces on-chain verification. The AI assistant retrieves only context allowed for the requesting wallet's group.

```text
Student / Professor / Admin UI
          |
          v
Express API -- PostgreSQL + pgvector -- Redis -- Object storage
          |
          v
Hardhat / Besu-compatible EVM contracts
```

## Local Setup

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

The default `.env.example` enables the production-shaped local stack:

- `DATA_STORE=postgres` uses PostgreSQL plus pgvector for announcement, document, and chunk indexes.
- `QUEUE_DRIVER=bullmq` sends embedding/indexing work through Redis and BullMQ.
- `OBJECT_STORAGE_DRIVER=local` stores uploaded files under `LOCAL_UPLOAD_DIR` by content hash.
- `LLM_PROVIDER=openai` enables OpenAI embeddings and answers when `OPENAI_API_KEY` is set. Use `mock` only for credential-free tests and demos.
- `npm --workspace apps/api run worker:ingestion` processes BullMQ jobs that chunk uploaded text, generates embeddings, and writes pgvector rows.
- `npm --workspace apps/api run worker:indexer` runs the background blockchain indexer that refreshes the derived DB/vector cache from contract events.

Document bytes can be registered as JSON with `contentBase64` or uploaded as multipart form data to `POST /api/documents/upload` with a `file` field.

## Workspaces

- `contracts/` - Solidity source of truth.
- `apps/api/` - Express API, blockchain adapter, RAG orchestration.
- `apps/web/` - Vanilla DApp interfaces.
- `packages/shared/` - Shared types, constants, and validation.
- `docs/` - Architecture, ADRs, test plan, and integration reports.
- `infra/` - Docker and reverse proxy assets.

## Quality Gates

```bash
npm run compile
npm test
npm run lint
```

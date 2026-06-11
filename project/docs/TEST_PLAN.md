# Decentralised Academic Assistant Test Plan

## Scope

The test suite covers the four deployable layers that matter for grading:

- Smart contracts under `contracts/`
- API behavior under `apps/api`
- Permission-aware retrieval behavior under `test/rag`
- Browser smoke flows under `apps/web`

## Coverage Matrix

| Area                            | File                                                | Happy paths                                                                        | Failure paths                                                                                    |
| ------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Contracts with Hardhat and viem | `test/contracts/AcademicAssistant.contract.test.ts` | Role/group assignment, announcement publish, document registration, acknowledgment | Student publishing, wrong-group acknowledgment, duplicate acknowledgment, tampered document hash |
| API integration                 | `apps/api/test/academicAssistant.api.test.ts`       | Health, dev session, feed, chat, publish, acknowledge, document verify             | Unauthenticated access, malformed chat payload                                                   |
| Contract proof services         | `apps/api/test/contractProofServices.test.ts`       | Verified announcement, document, and acknowledgment proof storage                  | Missing transaction hash in contract mode                                                        |
| Viem gateway                    | `apps/api/test/viemGateway.test.ts`                 | Role/group reads, event receipt verification, document verification                | Mismatched transaction metadata                                                                  |
| RAG permission model            | `test/rag/RagPermissions.test.ts`                   | Public plus permitted course retrieval, private allow-list retrieval               | Cross-course access, revoked-course leakage, prompt-injection leakage                            |
| Frontend smoke                  | `apps/web/tests/dapp.smoke.spec.ts`                 | Demo session, feed load, chat, publish, acknowledgment                             | Requires running API and web app                                                                 |

## Required Commands

```bash
npm install
npm run compile
npm run test:contracts
npm run test:api
WEB_BASE_URL=http://localhost:3000 npm --workspace apps/web run test
```

RAG permission tests are adapter-based by design:

```bash
RAG_TEST_ADAPTER=./path/to/adapter.ts npx vitest run test/rag
```

## Acceptance Gates

- Contract tests must prove that only professors can publish/register and only eligible students can acknowledge.
- API tests must prove protected routes reject missing sessions and that RAG filters by the principal's groups before answer generation.
- Frontend smoke tests must prove a user can start a session, ask a question, publish an announcement, and acknowledge it.
- Any external LLM dependency must have a mock/demo mode so graders can run the project without paid credentials.

## Current Notes

The API keeps `BLOCKCHAIN_MODE=demo` for credential-free local demos. Production-shaped runs should switch to `BLOCKCHAIN_MODE=viem`, provide deployed addresses, and configure the browser `VITE_*` contract variables so wallet-submitted transactions can be verified by API receipt checks.

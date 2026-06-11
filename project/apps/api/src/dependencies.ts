import { env } from "./config/env";
import { logger } from "./shared/logging/logger";
import { createPostgresPool, runMigrations } from "./shared/db/postgres";
import { createRedisClient } from "./shared/cache/redis";
import { AcknowledgmentsService } from "./modules/acknowledgments/acknowledgments.service";
import { InMemoryAnnouncementsRepository } from "./modules/announcements/announcements.repository";
import { PostgresAnnouncementsRepository } from "./modules/announcements/PostgresAnnouncementsRepository";
import { AnnouncementsService } from "./modules/announcements/announcements.service";
import { AuthService } from "./modules/auth/auth.service";
import {
  InMemoryNonceRepository,
  RedisNonceRepository,
} from "./modules/auth/nonce.repository";
import { BlockchainService } from "./modules/blockchain/blockchain.service";
import type {
  AnnouncementRecord,
  DocumentRecord,
} from "./modules/blockchain/blockchain.types";
import { DemoBlockchainGateway } from "./modules/blockchain/demo-blockchain.gateway";
import { ViemBlockchainGateway } from "./modules/blockchain/viem-blockchain.adapter";
import { ChatService } from "./modules/chat/chat.service";
import { InMemoryDocumentsRepository } from "./modules/documents/documents.repository";
import { PostgresDocumentsRepository } from "./modules/documents/PostgresDocumentsRepository";
import { DocumentsService } from "./modules/documents/documents.service";
import { LocalContentStorage } from "./modules/storage/content-storage";
import {
  HashEmbeddingClient,
  OpenAIEmbeddingClient,
} from "./modules/rag/embedding.client";
import {
  ExtractiveChatClient,
  OpenAIChatClient,
} from "./modules/rag/llm.client";
import {
  InMemoryRagIndexRepository,
  PostgresRagIndexRepository,
} from "./modules/rag/rag-index.repository";
import { RagIndexingService } from "./modules/rag/rag-indexing.service";
import {
  BullMqIngestionQueue,
  InlineIngestionQueue,
} from "./modules/jobs/ingestion.queue";
import { BlockchainIndexer } from "./modules/indexer/blockchain-indexer";

export interface DependencyOptions {
  startIndexer?: boolean;
  startQueueWorker?: boolean;
}

export const createDependencies = (options: DependencyOptions = {}) => {
  const gateway =
    env.BLOCKCHAIN_MODE === "viem"
      ? new ViemBlockchainGateway(env, logger)
      : new DemoBlockchainGateway();
  const blockchainService = new BlockchainService(gateway);
  const postgresPool =
    env.DATA_STORE === "postgres" ? createPostgresPool(env) : undefined;
  const postgresReady =
    postgresPool && env.MIGRATIONS_ON_START
      ? runMigrations(postgresPool, logger)
      : Promise.resolve();
  const redisClient = env.REDIS_URL ? createRedisClient(env) : undefined;
  const nonceRepository = redisClient
    ? new RedisNonceRepository(redisClient, env.AUTH_NONCE_TTL_SECONDS)
    : new InMemoryNonceRepository();
  const seedAnnouncements: AnnouncementRecord[] = [
    {
      id: "demo-exam",
      title: "Midterm exam schedule",
      body: "The blockchain midterm is scheduled for Friday at 10:00 in room B204. Bring your laptop and MetaMask wallet.",
      groupIds: [],
      authorAddress: "0x0000000000000000000000000000000000000001",
      createdAt: new Date().toISOString(),
      contractReference: "demo:AnnouncementLog:1",
      metadata: { category: "exam", contentHash: "sha256:demo" },
    },
  ];
  const seedDocuments: DocumentRecord[] = [
    {
      id: "demo-syllabus",
      title: "Blockchain course syllabus",
      description:
        "Course outline, grading weights, project deliverables, and weekly module plan.",
      groupIds: [],
      checksum: "sha256:demo-syllabus",
      mimeType: "application/pdf",
      publisherAddress: "0x0000000000000000000000000000000000000001",
      createdAt: new Date().toISOString(),
      contractReference: "demo:DocumentRegistry:1",
    },
  ];
  const announcementsRepository = postgresPool
    ? new PostgresAnnouncementsRepository(postgresPool, postgresReady)
    : new InMemoryAnnouncementsRepository(seedAnnouncements);
  const documentsRepository = postgresPool
    ? new PostgresDocumentsRepository(postgresPool, postgresReady)
    : new InMemoryDocumentsRepository(seedDocuments);
  const ragIndex = postgresPool
    ? new PostgresRagIndexRepository(postgresPool, postgresReady)
    : new InMemoryRagIndexRepository();
  const embeddingClient =
    env.LLM_PROVIDER === "openai"
      ? new OpenAIEmbeddingClient(env)
      : new HashEmbeddingClient(env.RAG_EMBEDDING_DIMENSIONS);
  const llmClient =
    env.LLM_PROVIDER === "openai"
      ? new OpenAIChatClient(env)
      : new ExtractiveChatClient();
  const ragIndexingService = new RagIndexingService(embeddingClient, ragIndex);
  const ingestionQueue =
    env.QUEUE_DRIVER === "bullmq" && env.REDIS_URL
      ? new BullMqIngestionQueue(
          env.REDIS_URL,
          ragIndexingService,
          logger,
          options.startQueueWorker ?? false,
        )
      : new InlineIngestionQueue(ragIndexingService);
  const contentStorage = new LocalContentStorage(env.LOCAL_UPLOAD_DIR);

  const authService = new AuthService(nonceRepository, blockchainService, env);
  const announcementsService = new AnnouncementsService(
    announcementsRepository,
    blockchainService,
    ingestionQueue,
  );
  const documentsService = new DocumentsService(
    documentsRepository,
    blockchainService,
    contentStorage,
    ingestionQueue,
  );
  const acknowledgmentsService = new AcknowledgmentsService(blockchainService);
  const chatService = new ChatService(
    announcementsRepository,
    documentsRepository,
    embeddingClient,
    ragIndex,
    llmClient,
    ragIndexingService,
  );
  const blockchainIndexer = new BlockchainIndexer(
    blockchainService,
    announcementsRepository,
    documentsRepository,
    ingestionQueue,
    env.INDEXER_INTERVAL_MS,
    logger,
  );

  if (options.startIndexer ?? env.INDEXER_ENABLED) {
    blockchainIndexer.start();
  }

  return {
    authService,
    blockchainService,
    announcementsService,
    documentsService,
    acknowledgmentsService,
    chatService,
    ingestionQueue,
    blockchainIndexer,
    postgresPool,
    redisClient,
  };
};

export type ApiDependencies = ReturnType<typeof createDependencies>;

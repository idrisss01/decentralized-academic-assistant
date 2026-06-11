import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import type { Logger } from "pino";
import type {
  AnnouncementRecord,
  DocumentRecord,
} from "../blockchain/blockchain.types";
import type { RagIndexingService } from "../rag/rag-indexing.service";

type IngestionJob =
  | { kind: "announcement"; record: AnnouncementRecord }
  | { kind: "document"; record: DocumentRecord };

export interface IngestionQueue {
  enqueueAnnouncement(record: AnnouncementRecord): Promise<void>;
  enqueueDocument(record: DocumentRecord): Promise<void>;
  close(): Promise<void>;
}

export class InlineIngestionQueue implements IngestionQueue {
  public constructor(private readonly indexingService: RagIndexingService) {}

  public async enqueueAnnouncement(record: AnnouncementRecord): Promise<void> {
    await this.indexingService.indexAnnouncement(record);
  }

  public async enqueueDocument(record: DocumentRecord): Promise<void> {
    await this.indexingService.indexDocument(record);
  }

  public async close(): Promise<void> {}
}

export class BullMqIngestionQueue implements IngestionQueue {
  private readonly connection: IORedis;
  private readonly queue: Queue<IngestionJob>;
  private readonly worker?: Worker<IngestionJob>;

  public constructor(
    redisUrl: string,
    indexingService: RagIndexingService | undefined,
    logger: Logger,
    startWorker = false,
  ) {
    this.connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.queue = new Queue<IngestionJob>("rag-ingestion", {
      connection: this.connection,
    });
    this.worker =
      startWorker && indexingService
        ? new Worker<IngestionJob>(
            "rag-ingestion",
            async (job) => {
              if (job.data.kind === "announcement") {
                await indexingService.indexAnnouncement(job.data.record);
                return;
              }
              await indexingService.indexDocument(job.data.record);
            },
            { connection: this.connection },
          )
        : undefined;
    this.worker?.on("failed", (job, error) => {
      logger.error({ jobId: job?.id, err: error }, "RAG ingestion job failed");
    });
  }

  public async enqueueAnnouncement(record: AnnouncementRecord): Promise<void> {
    await this.queue.add(
      "index-announcement",
      { kind: "announcement", record },
      { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
    );
  }

  public async enqueueDocument(record: DocumentRecord): Promise<void> {
    await this.queue.add(
      "index-document",
      { kind: "document", record },
      { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
    );
  }

  public async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
    await this.connection.quit();
  }
}

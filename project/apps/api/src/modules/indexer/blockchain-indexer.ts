import type { Logger } from "pino";
import type { AnnouncementsRepository } from "../announcements/announcements.repository";
import type { BlockchainService } from "../blockchain/blockchain.service";
import type { DocumentsRepository } from "../documents/documents.repository";
import type { IngestionQueue } from "../jobs/ingestion.queue";

export class BlockchainIndexer {
  private timer: NodeJS.Timeout | undefined;

  public constructor(
    private readonly blockchainService: BlockchainService,
    private readonly announcementsRepository: AnnouncementsRepository,
    private readonly documentsRepository: DocumentsRepository,
    private readonly ingestionQueue: IngestionQueue,
    private readonly intervalMs: number,
    private readonly logger: Logger,
  ) {}

  public start(): void {
    if (this.timer) {
      return;
    }

    void this.syncOnce();
    this.timer = setInterval(() => void this.syncOnce(), this.intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  public async syncOnce(): Promise<void> {
    try {
      const [announcements, documents] = await Promise.all([
        this.blockchainService.listAnnouncements({ groupIds: [], limit: 100 }),
        this.blockchainService.listDocuments({ groupIds: [], limit: 100 }),
      ]);

      await Promise.all([
        ...announcements.map(async (record) => {
          await this.announcementsRepository.create(record);
          await this.ingestionQueue.enqueueAnnouncement(record);
        }),
        ...documents.map(async (record) => {
          await this.documentsRepository.create(record);
          await this.ingestionQueue.enqueueDocument(record);
        }),
      ]);

      this.logger.debug(
        {
          announcements: announcements.length,
          documents: documents.length,
        },
        "Blockchain indexer sync completed",
      );
    } catch (error) {
      this.logger.error({ err: error }, "Blockchain indexer sync failed");
    }
  }
}

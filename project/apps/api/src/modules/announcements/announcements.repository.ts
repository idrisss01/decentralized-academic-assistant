import type { BlockchainService } from "../blockchain/blockchain.service";
import type {
  AnnouncementRecord,
  GroupId,
} from "../blockchain/blockchain.types";

export interface ListAnnouncementsOptions {
  groupIds: GroupId[];
  limit: number;
  cursor?: string;
}

export interface AnnouncementsRepository {
  list(options: ListAnnouncementsOptions): Promise<AnnouncementRecord[]>;
  getById(id: string): Promise<AnnouncementRecord | null>;
  create(record: AnnouncementRecord): Promise<AnnouncementRecord>;
}

export class ContractAnnouncementsRepository implements AnnouncementsRepository {
  public constructor(private readonly blockchainService: BlockchainService) {}

  public list(
    options: ListAnnouncementsOptions,
  ): Promise<AnnouncementRecord[]> {
    return this.blockchainService.listAnnouncements(options);
  }

  public getById(id: string): Promise<AnnouncementRecord | null> {
    return this.blockchainService.getAnnouncement(id);
  }

  public async create(
    _record: AnnouncementRecord,
  ): Promise<AnnouncementRecord> {
    throw new Error(
      "ContractAnnouncementsRepository.create is not wired to ABI transactions.",
    );
  }
}

export class InMemoryAnnouncementsRepository implements AnnouncementsRepository {
  private readonly records = new Map<string, AnnouncementRecord>();

  public constructor(seed: AnnouncementRecord[] = []) {
    for (const record of seed) {
      this.records.set(record.id, record);
    }
  }

  public async list(
    options: ListAnnouncementsOptions,
  ): Promise<AnnouncementRecord[]> {
    const allowed = new Set(options.groupIds);
    return [...this.records.values()]
      .filter(
        (record) =>
          record.groupIds.length === 0 ||
          record.groupIds.some((groupId) => allowed.has(groupId)),
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, options.limit);
  }

  public async getById(id: string): Promise<AnnouncementRecord | null> {
    return this.records.get(id) ?? null;
  }

  public async create(record: AnnouncementRecord): Promise<AnnouncementRecord> {
    this.records.set(record.id, record);
    return record;
  }
}

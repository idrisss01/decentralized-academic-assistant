import type { BlockchainService } from "../blockchain/blockchain.service";
import type { DocumentRecord, GroupId } from "../blockchain/blockchain.types";

export interface ListDocumentsOptions {
  groupIds: GroupId[];
  limit: number;
  cursor?: string;
}

export interface DocumentsRepository {
  list(options: ListDocumentsOptions): Promise<DocumentRecord[]>;
  getById(id: string): Promise<DocumentRecord | null>;
  getByChecksum(checksum: string): Promise<DocumentRecord | null>;
  create(record: DocumentRecord): Promise<DocumentRecord>;
}

export class ContractDocumentsRepository implements DocumentsRepository {
  public constructor(private readonly blockchainService: BlockchainService) {}

  public list(options: ListDocumentsOptions): Promise<DocumentRecord[]> {
    return this.blockchainService.listDocuments(options);
  }

  public getById(id: string): Promise<DocumentRecord | null> {
    return this.blockchainService.getDocument(id);
  }

  public getByChecksum(_checksum: string): Promise<DocumentRecord | null> {
    return Promise.resolve(null);
  }

  public async create(_record: DocumentRecord): Promise<DocumentRecord> {
    throw new Error(
      "ContractDocumentsRepository.create is not wired to ABI transactions.",
    );
  }
}

export class InMemoryDocumentsRepository implements DocumentsRepository {
  private readonly records = new Map<string, DocumentRecord>();

  public constructor(seed: DocumentRecord[] = []) {
    for (const record of seed) {
      this.records.set(record.id, record);
    }
  }

  public async list(options: ListDocumentsOptions): Promise<DocumentRecord[]> {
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

  public async getById(id: string): Promise<DocumentRecord | null> {
    return this.records.get(id) ?? null;
  }

  public async getByChecksum(checksum: string): Promise<DocumentRecord | null> {
    return (
      [...this.records.values()].find(
        (record) => record.checksum === checksum,
      ) ?? null
    );
  }

  public async create(record: DocumentRecord): Promise<DocumentRecord> {
    this.records.set(record.id, record);
    return record;
  }
}

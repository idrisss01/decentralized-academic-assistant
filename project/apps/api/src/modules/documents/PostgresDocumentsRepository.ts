import type { PostgresPool } from "../../shared/db/postgres";
import type { DocumentRecord } from "../blockchain/blockchain.types";
import type {
  DocumentsRepository,
  ListDocumentsOptions,
} from "./documents.repository";

export class PostgresDocumentsRepository implements DocumentsRepository {
  public constructor(
    private readonly pool: PostgresPool,
    private readonly ready: Promise<void> = Promise.resolve(),
  ) {}

  public async list(options: ListDocumentsOptions): Promise<DocumentRecord[]> {
    await this.ready;
    const result = await this.pool.query(
      `
        SELECT *
        FROM documents
        WHERE cardinality(group_ids) = 0 OR group_ids && $1::text[]
        ORDER BY created_at DESC
        LIMIT $2
      `,
      [options.groupIds, options.limit],
    );
    return result.rows.map(rowToDocument);
  }

  public async getById(id: string): Promise<DocumentRecord | null> {
    await this.ready;
    const result = await this.pool.query(
      "SELECT * FROM documents WHERE id = $1",
      [id],
    );
    return result.rowCount ? rowToDocument(result.rows[0]) : null;
  }

  public async getByChecksum(checksum: string): Promise<DocumentRecord | null> {
    await this.ready;
    const result = await this.pool.query(
      "SELECT * FROM documents WHERE checksum = $1",
      [checksum],
    );
    return result.rowCount ? rowToDocument(result.rows[0]) : null;
  }

  public async create(record: DocumentRecord): Promise<DocumentRecord> {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO documents (
          id,
          title,
          description,
          group_ids,
          content_uri,
          checksum,
          mime_type,
          publisher_address,
          created_at,
          updated_at,
          contract_reference,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          group_ids = EXCLUDED.group_ids,
          content_uri = EXCLUDED.content_uri,
          checksum = EXCLUDED.checksum,
          mime_type = EXCLUDED.mime_type,
          publisher_address = EXCLUDED.publisher_address,
          created_at = EXCLUDED.created_at,
          updated_at = EXCLUDED.updated_at,
          contract_reference = EXCLUDED.contract_reference,
          metadata = EXCLUDED.metadata
      `,
      [
        record.id,
        record.title,
        record.description,
        record.groupIds,
        record.contentUri,
        record.checksum,
        record.mimeType,
        record.publisherAddress,
        record.createdAt,
        record.updatedAt,
        record.contractReference,
        record.metadata ?? {},
      ],
    );
    return record;
  }
}

const rowToDocument = (row: Record<string, unknown>): DocumentRecord => ({
  id: row.id as string,
  title: row.title as string,
  description: row.description as string | undefined,
  groupIds: row.group_ids as string[],
  contentUri: row.content_uri as string | undefined,
  checksum: row.checksum as string | undefined,
  mimeType: row.mime_type as string | undefined,
  publisherAddress: row.publisher_address as DocumentRecord["publisherAddress"],
  createdAt: new Date(row.created_at as string).toISOString(),
  updatedAt: row.updated_at
    ? new Date(row.updated_at as string).toISOString()
    : undefined,
  contractReference: row.contract_reference as string | undefined,
  metadata: row.metadata as Record<string, unknown> | undefined,
});

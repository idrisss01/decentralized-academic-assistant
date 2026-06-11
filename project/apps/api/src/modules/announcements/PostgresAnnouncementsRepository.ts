import type { PostgresPool } from "../../shared/db/postgres";
import type { AnnouncementRecord } from "../blockchain/blockchain.types";
import type {
  AnnouncementsRepository,
  ListAnnouncementsOptions,
} from "./announcements.repository";

export class PostgresAnnouncementsRepository implements AnnouncementsRepository {
  public constructor(
    private readonly pool: PostgresPool,
    private readonly ready: Promise<void> = Promise.resolve(),
  ) {}

  public async list(
    options: ListAnnouncementsOptions,
  ): Promise<AnnouncementRecord[]> {
    await this.ready;
    const result = await this.pool.query(
      `
        SELECT *
        FROM announcements
        WHERE cardinality(group_ids) = 0 OR group_ids && $1::text[]
        ORDER BY created_at DESC
        LIMIT $2
      `,
      [options.groupIds, options.limit],
    );
    return result.rows.map(rowToAnnouncement);
  }

  public async getById(id: string): Promise<AnnouncementRecord | null> {
    await this.ready;
    const result = await this.pool.query(
      "SELECT * FROM announcements WHERE id = $1",
      [id],
    );
    return result.rowCount ? rowToAnnouncement(result.rows[0]) : null;
  }

  public async create(record: AnnouncementRecord): Promise<AnnouncementRecord> {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO announcements (
          id,
          title,
          body,
          group_ids,
          author_address,
          created_at,
          updated_at,
          contract_reference,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          body = EXCLUDED.body,
          group_ids = EXCLUDED.group_ids,
          author_address = EXCLUDED.author_address,
          created_at = EXCLUDED.created_at,
          updated_at = EXCLUDED.updated_at,
          contract_reference = EXCLUDED.contract_reference,
          metadata = EXCLUDED.metadata
      `,
      [
        record.id,
        record.title,
        record.body,
        record.groupIds,
        record.authorAddress,
        record.createdAt,
        record.updatedAt,
        record.contractReference,
        record.metadata ?? {},
      ],
    );
    return record;
  }
}

const rowToAnnouncement = (
  row: Record<string, unknown>,
): AnnouncementRecord => ({
  id: row.id as string,
  title: row.title as string,
  body: row.body as string,
  groupIds: row.group_ids as string[],
  authorAddress: row.author_address as AnnouncementRecord["authorAddress"],
  createdAt: new Date(row.created_at as string).toISOString(),
  updatedAt: row.updated_at
    ? new Date(row.updated_at as string).toISOString()
    : undefined,
  contractReference: row.contract_reference as string | undefined,
  metadata: row.metadata as Record<string, unknown> | undefined,
});

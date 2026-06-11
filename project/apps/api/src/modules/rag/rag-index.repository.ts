import { randomUUID } from "node:crypto";
import type { PostgresPool } from "../../shared/db/postgres";

export type RagSourceType = "announcement" | "document";

export interface RagChunk {
  id: string;
  sourceType: RagSourceType;
  sourceId: string;
  title: string;
  body: string;
  groupIds: string[];
  contentHash?: string;
  contentUri?: string;
  contractReference?: string;
  metadata?: Record<string, unknown>;
  embedding: number[];
}

export interface RagSearchResult extends RagChunk {
  score: number;
}

export interface RagIndexRepository {
  upsertChunk(chunk: RagChunk): Promise<void>;
  search(input: {
    embedding: number[];
    groupIds: string[];
    limit: number;
  }): Promise<RagSearchResult[]>;
}

export class InMemoryRagIndexRepository implements RagIndexRepository {
  private readonly chunks = new Map<string, RagChunk>();

  public async upsertChunk(chunk: RagChunk): Promise<void> {
    this.chunks.set(chunk.id, chunk);
  }

  public async search(input: {
    embedding: number[];
    groupIds: string[];
    limit: number;
  }): Promise<RagSearchResult[]> {
    const allowed = new Set(input.groupIds);
    return [...this.chunks.values()]
      .filter(
        (chunk) =>
          chunk.groupIds.length === 0 ||
          chunk.groupIds.some((groupId) => allowed.has(groupId)),
      )
      .map((chunk) => ({
        ...chunk,
        score: cosineSimilarity(input.embedding, chunk.embedding),
      }))
      .sort((left, right) => right.score - left.score)
      .slice(0, input.limit);
  }
}

export class PostgresRagIndexRepository implements RagIndexRepository {
  public constructor(
    private readonly pool: PostgresPool,
    private readonly ready: Promise<void> = Promise.resolve(),
  ) {}

  public async upsertChunk(chunk: RagChunk): Promise<void> {
    await this.ready;
    await this.pool.query(
      `
        INSERT INTO rag_chunks (
          id,
          source_type,
          source_id,
          title,
          body,
          group_ids,
          content_hash,
          content_uri,
          contract_reference,
          metadata,
          embedding,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::vector, now())
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          body = EXCLUDED.body,
          group_ids = EXCLUDED.group_ids,
          content_hash = EXCLUDED.content_hash,
          content_uri = EXCLUDED.content_uri,
          contract_reference = EXCLUDED.contract_reference,
          metadata = EXCLUDED.metadata,
          embedding = EXCLUDED.embedding,
          updated_at = now()
      `,
      [
        chunk.id,
        chunk.sourceType,
        chunk.sourceId,
        chunk.title,
        chunk.body,
        chunk.groupIds,
        chunk.contentHash,
        chunk.contentUri,
        chunk.contractReference,
        chunk.metadata ?? {},
        vectorToSql(chunk.embedding),
      ],
    );
  }

  public async search(input: {
    embedding: number[];
    groupIds: string[];
    limit: number;
  }): Promise<RagSearchResult[]> {
    await this.ready;
    const result = await this.pool.query(
      `
        SELECT *,
          1 - (embedding <=> $1::vector) AS score
        FROM rag_chunks
        WHERE cardinality(group_ids) = 0 OR group_ids && $2::text[]
        ORDER BY embedding <=> $1::vector
        LIMIT $3
      `,
      [vectorToSql(input.embedding), input.groupIds, input.limit],
    );
    return result.rows.map(rowToRagSearchResult);
  }
}

export const createRagChunkId = (sourceType: RagSourceType, sourceId: string) =>
  `${sourceType}:${sourceId}:chunk:${randomUUID()}`;

const vectorToSql = (embedding: number[]): string => `[${embedding.join(",")}]`;

const cosineSimilarity = (left: number[], right: number[]): number => {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] * left[index];
    rightMagnitude += right[index] * right[index];
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) {
    return 0;
  }

  return dot / Math.sqrt(leftMagnitude * rightMagnitude);
};

const rowToRagSearchResult = (
  row: Record<string, unknown>,
): RagSearchResult => ({
  id: row.id as string,
  sourceType: row.source_type as RagSourceType,
  sourceId: row.source_id as string,
  title: row.title as string,
  body: row.body as string,
  groupIds: row.group_ids as string[],
  contentHash: row.content_hash as string | undefined,
  contentUri: row.content_uri as string | undefined,
  contractReference: row.contract_reference as string | undefined,
  metadata: row.metadata as Record<string, unknown> | undefined,
  embedding: [],
  score: Number(row.score ?? 0),
});

import type {
  AnnouncementRecord,
  DocumentRecord,
} from "../blockchain/blockchain.types";
import type { EmbeddingClient } from "./embedding.client";
import type { RagIndexRepository, RagSourceType } from "./rag-index.repository";

export class RagIndexingService {
  public constructor(
    private readonly embeddings: EmbeddingClient,
    private readonly index: RagIndexRepository,
  ) {}

  public async indexAnnouncement(record: AnnouncementRecord): Promise<void> {
    await this.indexSource({
      sourceType: "announcement",
      sourceId: record.id,
      title: record.title,
      text: record.body,
      groupIds: record.groupIds,
      contentHash: getStringMetadata(record.metadata, "contentHash"),
      contractReference: record.contractReference,
      metadata: record.metadata,
    });
  }

  public async indexDocument(record: DocumentRecord): Promise<void> {
    const extractedText = getStringMetadata(record.metadata, "extractedText");
    const text = [extractedText, record.description, record.contentUri]
      .filter(Boolean)
      .join("\n");
    await this.indexSource({
      sourceType: "document",
      sourceId: record.id,
      title: record.title,
      text: text || "Registered course document",
      groupIds: record.groupIds,
      contentHash: record.checksum,
      contentUri: record.contentUri,
      contractReference: record.contractReference,
      metadata: record.metadata,
    });
  }

  private async indexSource(input: {
    sourceType: RagSourceType;
    sourceId: string;
    title: string;
    text: string;
    groupIds: string[];
    contentHash?: string;
    contentUri?: string;
    contractReference?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const chunks = chunkText(input.text);
    await Promise.all(
      chunks.map(async (body, index) => {
        const embedding = await this.embeddings.embed(
          `${input.title}\n${body}`,
        );
        await this.index.upsertChunk({
          id: `${input.sourceType}:${input.sourceId}:chunk:${index}`,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          title: input.title,
          body,
          groupIds: input.groupIds,
          contentHash: input.contentHash,
          contentUri: input.contentUri,
          contractReference: input.contractReference,
          metadata: input.metadata,
          embedding,
        });
      }),
    );
  }
}

const chunkText = (text: string): string[] => {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) {
    return [];
  }

  const chunks: string[] = [];
  for (let index = 0; index < clean.length; index += 1200) {
    chunks.push(clean.slice(index, index + 1400));
  }
  return chunks;
};

const getStringMetadata = (
  metadata: Record<string, unknown> | undefined,
  key: string,
): string | undefined => {
  const value = metadata?.[key];
  return typeof value === "string" ? value : undefined;
};

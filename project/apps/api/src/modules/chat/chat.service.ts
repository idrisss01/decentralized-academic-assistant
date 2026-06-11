import type { AuthPrincipal } from "../auth/auth.types";
import type { AnnouncementsRepository } from "../announcements/announcements.repository";
import type { DocumentsRepository } from "../documents/documents.repository";
import type { EmbeddingClient } from "../rag/embedding.client";
import type { LlmClient, RagCitation } from "../rag/llm.client";
import type { RagIndexRepository } from "../rag/rag-index.repository";
import type { RagIndexingService } from "../rag/rag-indexing.service";

export interface ChatRequest {
  message: string;
  limit: number;
}

export class ChatService {
  public constructor(
    private readonly announcementsRepository: AnnouncementsRepository,
    private readonly documentsRepository: DocumentsRepository,
    private readonly embeddings: EmbeddingClient,
    private readonly ragIndex: RagIndexRepository,
    private readonly llm: LlmClient,
    private readonly indexingService: RagIndexingService,
  ) {}

  public async answer(principal: AuthPrincipal, input: ChatRequest) {
    const groupIds = principal.groups.map((group) => group.id);
    const queryEmbedding = await this.embeddings.embed(input.message);
    let citations = await this.retrieveCitations({
      queryEmbedding,
      groupIds,
      limit: input.limit,
    });

    if (citations.length === 0) {
      await this.indexPermittedContext(groupIds, input.limit);
      citations = await this.retrieveCitations({
        queryEmbedding,
        groupIds,
        limit: input.limit,
      });
    }

    return {
      answer:
        citations.length === 0
          ? "I could not find permitted course context for that question yet."
          : await this.llm.answer({ question: input.message, citations }),
      citations,
      permission: {
        walletAddress: principal.walletAddress,
        groups: groupIds,
        filteredBeforeRetrieval: true,
      },
    };
  }

  private async retrieveCitations(input: {
    queryEmbedding: number[];
    groupIds: string[];
    limit: number;
  }): Promise<RagCitation[]> {
    const chunks = await this.ragIndex.search({
      embedding: input.queryEmbedding,
      groupIds: input.groupIds,
      limit: input.limit,
    });

    return chunks.map((chunk) => ({
      type: chunk.sourceType,
      id: chunk.sourceId,
      title: chunk.title,
      excerpt: chunk.body.slice(0, 220),
      score: chunk.score,
      contractReference: chunk.contractReference,
    }));
  }

  private async indexPermittedContext(
    groupIds: string[],
    limit: number,
  ): Promise<void> {
    const [announcements, documents] = await Promise.all([
      this.announcementsRepository.list({ groupIds, limit }),
      this.documentsRepository.list({ groupIds, limit }),
    ]);

    await Promise.all([
      ...announcements.map((record) =>
        this.indexingService.indexAnnouncement(record),
      ),
      ...documents.map((record) => this.indexingService.indexDocument(record)),
    ]);
  }
}

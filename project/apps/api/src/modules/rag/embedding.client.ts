import { createHash } from "node:crypto";
import OpenAI from "openai";
import type { Env } from "../../config/env";

export interface EmbeddingClient {
  embed(input: string): Promise<number[]>;
}

export class OpenAIEmbeddingClient implements EmbeddingClient {
  private readonly client: OpenAI;

  public constructor(private readonly env: Env) {
    this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }

  public async embed(input: string): Promise<number[]> {
    const response = await this.client.embeddings.create({
      model: this.env.EMBEDDING_MODEL,
      input,
      dimensions: this.env.RAG_EMBEDDING_DIMENSIONS,
    });
    return response.data[0]?.embedding ?? [];
  }
}

export class HashEmbeddingClient implements EmbeddingClient {
  public constructor(private readonly dimensions: number) {}

  public async embed(input: string): Promise<number[]> {
    const vector = new Array<number>(this.dimensions).fill(0);
    const terms = input
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((term) => term.length > 1);

    for (const term of terms) {
      const hash = createHash("sha256").update(term).digest();
      const index = hash.readUInt32BE(0) % this.dimensions;
      vector[index] += hash[4] % 2 === 0 ? 1 : -1;
    }

    const magnitude = Math.sqrt(
      vector.reduce((total, value) => total + value * value, 0),
    );
    return magnitude === 0 ? vector : vector.map((value) => value / magnitude);
  }
}

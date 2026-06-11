import OpenAI from "openai";
import type { Env } from "../../config/env";

export interface RagCitation {
  type: "announcement" | "document";
  id: string;
  title: string;
  excerpt: string;
  score: number;
  contractReference?: string;
}

export interface LlmClient {
  answer(input: {
    question: string;
    citations: RagCitation[];
  }): Promise<string>;
}

export class OpenAIChatClient implements LlmClient {
  private readonly client: OpenAI;

  public constructor(private readonly env: Env) {
    this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }

  public async answer(input: {
    question: string;
    citations: RagCitation[];
  }): Promise<string> {
    const context = input.citations
      .map(
        (citation, index) =>
          `[${index + 1}] ${citation.type}:${citation.id} ${citation.title}\n${citation.excerpt}`,
      )
      .join("\n\n");

    const response = await this.client.responses.create({
      model: this.env.CHAT_MODEL,
      input: [
        {
          role: "system",
          content:
            "You are an academic assistant. Answer only from the supplied authorised context. If the context is insufficient, say so. Keep citations visible by referring to source numbers.",
        },
        {
          role: "user",
          content: `Question: ${input.question}\n\nAuthorised context:\n${context}`,
        },
      ],
    });

    return response.output_text.trim();
  }
}

export class ExtractiveChatClient implements LlmClient {
  public async answer(input: {
    question: string;
    citations: RagCitation[];
  }): Promise<string> {
    const source = input.citations[0];
    if (!source) {
      return "I could not find permitted course context for that question yet.";
    }

    return `Based on permitted ${source.type} context, the closest match is "${source.title}". ${source.excerpt} Question: ${input.question}`;
  }
}

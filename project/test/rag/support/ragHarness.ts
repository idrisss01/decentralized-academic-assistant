import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export type RagVisibility = "public" | "course" | "private";

export type RagUser = {
  id: string;
  walletAddress: `0x${string}`;
  enrolledCourseIds: string[];
  revokedCourseIds?: string[];
};

export type RagDocumentFixture = {
  id: string;
  courseId: string | null;
  title: string;
  text: string;
  visibility: RagVisibility;
  allowedWallets?: `0x${string}`[];
  metadata?: Record<string, unknown>;
};

export type RagQuery = {
  user: RagUser;
  courseId: string | null;
  question: string;
};

export type RagCitation = {
  documentId: string;
  courseId: string | null;
  title: string;
  chunkId?: string;
};

export type RagQueryResult = {
  answer: string;
  citations: RagCitation[];
  refusalReason?: string;
};

export type RagHarness = {
  reset(): Promise<void>;
  seedDocuments(documents: RagDocumentFixture[]): Promise<void>;
  query(query: RagQuery): Promise<RagQueryResult>;
};

type RagHarnessModule = {
  createRagHarness?: () => Promise<RagHarness> | RagHarness;
  default?: () => Promise<RagHarness> | RagHarness;
};

function importTarget(adapterPath: string) {
  if (adapterPath.startsWith("file://")) {
    return adapterPath;
  }

  if (adapterPath.startsWith(".") || adapterPath.startsWith("/")) {
    return pathToFileURL(resolve(adapterPath)).href;
  }

  return adapterPath;
}

export async function loadRagHarness(): Promise<RagHarness> {
  const adapterPath = process.env.RAG_TEST_ADAPTER;

  if (!adapterPath) {
    throw new Error(
      "Set RAG_TEST_ADAPTER to a module exporting createRagHarness() before running RAG permission tests.",
    );
  }

  const module = (await import(importTarget(adapterPath))) as RagHarnessModule;
  const factory = module.createRagHarness ?? module.default;

  if (!factory) {
    throw new Error(
      `RAG_TEST_ADAPTER ${adapterPath} must export createRagHarness() or a default factory.`,
    );
  }

  return factory();
}

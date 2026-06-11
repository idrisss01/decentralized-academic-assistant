export interface Migration {
  id: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    id: "001_init_pgvector",
    sql: `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS announcements (
  id text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  group_ids text[] NOT NULL DEFAULT '{}',
  author_address text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz,
  contract_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS announcements_group_ids_idx
  ON announcements USING gin (group_ids);

CREATE TABLE IF NOT EXISTS documents (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text,
  group_ids text[] NOT NULL DEFAULT '{}',
  content_uri text,
  checksum text,
  mime_type text,
  publisher_address text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz,
  contract_reference text,
  metadata jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS documents_group_ids_idx
  ON documents USING gin (group_ids);

CREATE UNIQUE INDEX IF NOT EXISTS documents_checksum_idx
  ON documents (checksum)
  WHERE checksum IS NOT NULL;

CREATE TABLE IF NOT EXISTS rag_chunks (
  id text PRIMARY KEY,
  source_type text NOT NULL CHECK (source_type IN ('announcement', 'document')),
  source_id text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  group_ids text[] NOT NULL DEFAULT '{}',
  content_hash text,
  content_uri text,
  contract_reference text,
  metadata jsonb NOT NULL DEFAULT '{}',
  embedding vector(1536) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rag_chunks_source_idx
  ON rag_chunks (source_type, source_id);

CREATE INDEX IF NOT EXISTS rag_chunks_group_ids_idx
  ON rag_chunks USING gin (group_ids);

CREATE INDEX IF NOT EXISTS rag_chunks_embedding_idx
  ON rag_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

CREATE TABLE IF NOT EXISTS indexer_checkpoints (
  name text PRIMARY KEY,
  last_cursor text,
  last_block bigint,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];

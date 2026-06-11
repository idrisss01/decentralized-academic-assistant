import pg from "pg";
import type { Env } from "../../config/env";
import type { Logger } from "pino";
import { migrations } from "./migrations";

const { Pool } = pg;

export type PostgresPool = pg.Pool;

export const createPostgresPool = (env: Env): PostgresPool => {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to create a Postgres pool.");
  }

  return new Pool({ connectionString: env.DATABASE_URL });
};

export const runMigrations = async (
  pool: PostgresPool,
  logger: Logger,
): Promise<void> => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  for (const migration of migrations) {
    const applied = await pool.query(
      "SELECT 1 FROM schema_migrations WHERE id = $1",
      [migration.id],
    );
    if (applied.rowCount) {
      continue;
    }

    await pool.query("BEGIN");
    try {
      await pool.query(migration.sql);
      await pool.query("INSERT INTO schema_migrations (id) VALUES ($1)", [
        migration.id,
      ]);
      await pool.query("COMMIT");
      logger.info({ migration: migration.id }, "Applied Postgres migration");
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
  }

  logger.info("Postgres migrations are up to date");
};

import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const ethereumAddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const envBoolean = (defaultValue: boolean) =>
  z
    .preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }

      if (["true", "1", "yes", "on"].includes(value.toLowerCase())) {
        return true;
      }

      if (["false", "0", "no", "off"].includes(value.toLowerCase())) {
        return false;
      }

      return value;
    }, z.boolean())
    .default(defaultValue);

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().positive().default(3001),
    API_BASE_PATH: z.string().min(1).default("/api"),
    CORS_ORIGIN: z.string().default("*"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    JWT_SECRET: z
      .string()
      .min(32)
      .default("dev-only-change-me-before-production-32"),
    AUTH_MESSAGE_DOMAIN: z
      .string()
      .min(1)
      .default("Decentralised Academic Assistant"),
    AUTH_NONCE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    AUTH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    BLOCKCHAIN_MODE: z.enum(["demo", "viem"]).default("demo"),
    DATA_STORE: z.enum(["memory", "postgres"]).default("postgres"),
    DATABASE_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal("").transform(() => undefined)),
    MIGRATIONS_ON_START: envBoolean(true),
    REDIS_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal("").transform(() => undefined)),
    QUEUE_DRIVER: z.enum(["inline", "bullmq"]).default("bullmq"),
    OBJECT_STORAGE_DRIVER: z.enum(["local"]).default("local"),
    LOCAL_UPLOAD_DIR: z.string().min(1).default("./storage/uploads"),
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10_485_760),
    LLM_PROVIDER: z.enum(["mock", "openai"]).default("openai"),
    OPENAI_API_KEY: z
      .string()
      .min(1)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    EMBEDDING_MODEL: z.string().min(1).default("text-embedding-3-small"),
    CHAT_MODEL: z.string().min(1).default("gpt-4.1-mini"),
    RAG_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
    INDEXER_ENABLED: envBoolean(false),
    INDEXER_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
    RPC_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal("").transform(() => undefined)),
    CHAIN_ID: z.coerce.number().int().positive().optional(),
    ROLE_MANAGER_ADDRESS: ethereumAddressSchema,
    ANNOUNCEMENT_LOG_ADDRESS: ethereumAddressSchema,
    DOCUMENT_REGISTRY_ADDRESS: ethereumAddressSchema,
    ACKNOWLEDGMENT_LOG_ADDRESS: ethereumAddressSchema,
    RAG_DEFAULT_LIMIT: z.coerce.number().int().positive().max(25).default(6),
  })
  .superRefine((value, ctx) => {
    if (
      value.NODE_ENV === "production" &&
      value.JWT_SECRET === "dev-only-change-me-before-production-32"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be set to a production secret.",
      });
    }

    if (value.NODE_ENV === "production" && value.DATA_STORE === "memory") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATA_STORE"],
        message: "DATA_STORE=memory is only allowed for tests and demos.",
      });
    }

    if (value.NODE_ENV === "production" && value.LLM_PROVIDER === "mock") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["LLM_PROVIDER"],
        message: "LLM_PROVIDER=mock is only allowed for tests and demos.",
      });
    }

    if (value.RPC_URL && !value.CHAIN_ID) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CHAIN_ID"],
        message: "CHAIN_ID is required when RPC_URL is configured.",
      });
    }

    if (value.DATA_STORE === "postgres" && !value.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required when DATA_STORE=postgres.",
      });
    }

    if (value.QUEUE_DRIVER === "bullmq" && !value.REDIS_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REDIS_URL"],
        message: "REDIS_URL is required when QUEUE_DRIVER=bullmq.",
      });
    }

    if (value.NODE_ENV === "production" && !value.REDIS_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REDIS_URL"],
        message: "REDIS_URL is required in production for stateless nonces.",
      });
    }

    if (value.LLM_PROVIDER === "openai" && !value.OPENAI_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OPENAI_API_KEY"],
        message: "OPENAI_API_KEY is required when LLM_PROVIDER=openai.",
      });
    }
  });

export const env = envSchema.parse(process.env);

export type Env = typeof env;

export const corsOrigin =
  env.CORS_ORIGIN === "*"
    ? "*"
    : env.CORS_ORIGIN.split(",").map((origin) => origin.trim());

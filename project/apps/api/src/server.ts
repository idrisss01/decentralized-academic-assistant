import { createServer } from "node:http";
import { env } from "./config/env";
import { createApp } from "./app";
import { createDependencies } from "./dependencies";
import { logger } from "./shared/logging/logger";

const dependencies = createDependencies();
const server = createServer(createApp(dependencies));

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "Academic Assistant API listening");
});

const shutdown = (signal: NodeJS.Signals) => {
  logger.info({ signal }, "Shutting down API");
  server.close(() => {
    dependencies.blockchainIndexer.stop();
    void Promise.all([
      dependencies.ingestionQueue.close(),
      dependencies.postgresPool?.end() ?? Promise.resolve(),
      dependencies.redisClient?.quit() ?? Promise.resolve(),
    ]).finally(() => process.exit(0));
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

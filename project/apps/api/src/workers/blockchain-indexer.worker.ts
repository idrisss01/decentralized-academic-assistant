import { createDependencies } from "../dependencies";
import { logger } from "../shared/logging/logger";

const dependencies = createDependencies({
  startIndexer: false,
  startQueueWorker: false,
});

dependencies.blockchainIndexer.start();
logger.info("Blockchain indexer worker started");

const shutdown = (signal: NodeJS.Signals) => {
  logger.info({ signal }, "Stopping blockchain indexer worker");
  dependencies.blockchainIndexer.stop();
  void Promise.all([
    dependencies.ingestionQueue.close(),
    dependencies.postgresPool?.end() ?? Promise.resolve(),
    dependencies.redisClient?.quit() ?? Promise.resolve(),
  ]).finally(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

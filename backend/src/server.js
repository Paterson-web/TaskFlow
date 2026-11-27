const app = require('./app');
const { getConfig } = require('./config/env');
const { closePool } = require('./config/db');
const { logger } = require('./config/logger');
const { createShutdownHandler } = require('./utils/shutdown');

const config = getConfig();
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'serveur TaskFlow démarré');
});

const shutdown = createShutdownHandler({
  server,
  closePool,
  logger,
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

/**
 * Crée un gestionnaire d'arrêt gracieux conforme à ENF-05 :
 * - refuse les nouvelles connexions (server.close)
 * - ferme les connexions inactives (closeIdleConnections)
 * - ferme le pool PostgreSQL après drainage des requêtes
 * - force la sortie après timeoutMs (10 s par défaut)
 */
function createShutdownHandler({
  server,
  closePool,
  logger,
  exit = process.exit,
  timeoutMs = 10_000,
}) {
  let shuttingDown = false;

  return (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    logger.info({ signal }, 'arrêt demandé');
    const force = setTimeout(() => {
      logger.error({ signal }, "arrêt forcé après expiration du délai d'attente");
      exit(1);
    }, timeoutMs);
    if (typeof force.unref === 'function') {
      force.unref();
    }

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'erreur lors de la fermeture du serveur HTTP');
      }
      try {
        await closePool();
        clearTimeout(force);
        exit(closeErr ? 1 : 0);
      } catch (poolErr) {
        logger.error({ err: poolErr }, 'erreur lors de la fermeture du pool PostgreSQL');
        clearTimeout(force);
        exit(1);
      }
    });

    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
  };
}

module.exports = {
  createShutdownHandler,
};

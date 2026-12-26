const { Pool } = require('pg');
const { getConfig } = require('./env');
const { logger } = require('./logger');

// Inférieur au timeout de 3 s du healthcheck Compose : /api/health répond 503 au lieu d'expirer.
const CONNECTION_TIMEOUT_MS = 2_000;

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: getConfig().databaseUrl,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    });
    // Sans écouteur, la perte d'une connexion inactive arrêterait le processus Node.
    pool.on('error', (err) => {
      logger.error({ err }, 'connexion PostgreSQL inactive perdue');
    });
  }
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

async function withTransaction(fn) {
  const client = await getPool().connect();
  let releaseError;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      // Connexion dans un état inconnu : on la retire du pool et on préserve l'erreur d'origine.
      releaseError = rollbackErr;
      logger.error({ err: rollbackErr }, 'échec du ROLLBACK');
    }
    throw err;
  } finally {
    client.release(releaseError);
  }
}

async function checkConnection() {
  await query('SELECT 1');
  return true;
}

async function closePool() {
  if (pool) {
    const activePool = pool;
    pool = null;
    await activePool.end();
  }
}

module.exports = {
  getPool,
  query,
  withTransaction,
  checkConnection,
  closePool,
};

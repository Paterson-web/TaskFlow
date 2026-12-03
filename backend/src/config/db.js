const { Pool } = require('pg');
const { getConfig } = require('./env');

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: getConfig().databaseUrl,
    });
  }
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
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

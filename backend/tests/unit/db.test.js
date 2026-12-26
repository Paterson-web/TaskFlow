const { EventEmitter } = require('node:events');

jest.mock('pg', () => ({ Pool: jest.fn() }));
jest.mock('../../src/config/env', () => ({
  getConfig: () => ({ databaseUrl: 'postgresql://test', logLevel: 'silent' }),
}));

const { Pool } = require('pg');
const { logger } = require('../../src/config/logger');
const db = require('../../src/config/db');

describe('config/db', () => {
  let client;
  let pool;

  beforeEach(() => {
    client = { query: jest.fn().mockResolvedValue({ rows: [] }), release: jest.fn() };
    pool = new EventEmitter();
    pool.connect = jest.fn().mockResolvedValue(client);
    pool.end = jest.fn().mockResolvedValue();
    Pool.mockImplementation(() => pool);
  });

  afterEach(async () => {
    await db.closePool();
    jest.restoreAllMocks();
  });

  test('le délai de connexion reste inférieur au timeout du healthcheck (3 s)', () => {
    db.getPool();
    const { connectionTimeoutMillis } = Pool.mock.lastCall[0];
    expect(connectionTimeoutMillis).toBeGreaterThan(0);
    expect(connectionTimeoutMillis).toBeLessThan(3_000);
  });

  test('la perte d une connexion inactive est journalisée sans lever d exception', () => {
    const spy = jest.spyOn(logger, 'error').mockImplementation(() => {});
    const err = new Error('terminating connection');
    db.getPool();
    expect(() => pool.emit('error', err)).not.toThrow();
    expect(spy).toHaveBeenCalledWith({ err }, expect.any(String));
  });

  test('après un ROLLBACK réussi, le client retourne dans le pool', async () => {
    await expect(
      db.withTransaction(async () => {
        throw new Error('erreur métier');
      })
    ).rejects.toThrow('erreur métier');
    expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalledWith(undefined);
  });

  test('un ROLLBACK en échec préserve l erreur d origine et écarte le client', async () => {
    const rollbackErr = new Error('connexion perdue');
    client.query.mockImplementation(async (sql) => {
      if (sql === 'ROLLBACK') throw rollbackErr;
    });
    await expect(
      db.withTransaction(async () => {
        throw new Error('erreur métier');
      })
    ).rejects.toThrow('erreur métier');
    expect(client.release).toHaveBeenCalledWith(rollbackErr);
  });
});

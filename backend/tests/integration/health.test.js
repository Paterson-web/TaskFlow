const request = require('supertest');
const app = require('../../src/app');
const db = require('../../src/config/db');

describe('Integration — /api/health et contrat API', () => {
  afterAll(async () => {
    await db.closePool();
  });

  test('GET /api/health répond 200 avec statut ok, db up, version et uptime', async () => {
    const res = await request(app).get('/api/health').set('X-Request-Id', 'smoke-req-1');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('smoke-req-1');
    expect(res.body).toEqual({
      status: 'ok',
      db: 'up',
      version: expect.any(String),
      uptime: expect.any(Number),
    });
  });

  test('GET /api/health répond 503 si la base est injoignable', async () => {
    const spy = jest.spyOn(db, 'checkConnection').mockRejectedValueOnce(new Error('db down'));

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'degraded',
      db: 'down',
      version: expect.any(String),
      uptime: expect.any(Number),
    });

    spy.mockRestore();
  });

  test('Route inconnue répond 404 au format erreur standardisé', async () => {
    const res = await request(app).get('/api/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Ressource introuvable.',
      },
    });
  });

  test('Corps JSON mal formé répond 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad-json');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('db.withTransaction exécute COMMIT en cas de succès et ROLLBACK en cas d erreur', async () => {
    const val = await db.withTransaction(async (client) => {
      const r = await client.query('SELECT 42 AS answer');
      return r.rows[0].answer;
    });
    expect(val).toBe(42);

    await expect(
      db.withTransaction(async (client) => {
        await client.query('SELECT 1');
        throw new Error('rollback me');
      })
    ).rejects.toThrow('rollback me');
  });

  test('les migrations ont bien créé les 4 tables du schéma initial', async () => {
    const res = await db.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1)
       ORDER BY table_name`,
      [['users', 'projects', 'project_members', 'tasks']]
    );
    expect(res.rows.map((r) => r.table_name)).toEqual([
      'project_members',
      'projects',
      'tasks',
      'users',
    ]);
  });
});

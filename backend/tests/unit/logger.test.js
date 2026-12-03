const { Writable } = require('node:stream');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://u:p@localhost:5432/db';
process.env.JWT_SECRET = process.env.JWT_SECRET || '0123456789abcdef0123456789abcdef';

const { createLogger } = require('../../src/config/logger');

describe('config/logger (ENF-08)', () => {
  test('produit des logs JSON structurés et masque les données sensibles', () => {
    const lines = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString());
        cb();
      },
    });

    const log = createLogger({ level: 'info' }, stream);
    log.info(
      {
        requestId: 'req-123',
        password: 'super-secret-password',
        user: { passwordHash: '$2a$12$hash', token: 'jwt-token' },
        req: {
          headers: {
            cookie: 'taskflow_session=secret',
            authorization: 'Bearer abc',
          },
        },
      },
      'tentative connexion'
    );

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.service).toBe('taskflow-backend');
    expect(parsed.requestId).toBe('req-123');
    expect(parsed.msg).toBe('tentative connexion');
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.user.passwordHash).toBe('[REDACTED]');
    expect(parsed.user.token).toBe('[REDACTED]');
    expect(parsed.req.headers.cookie).toBe('[REDACTED]');
    expect(parsed.req.headers.authorization).toBe('[REDACTED]');
    expect(lines[0]).not.toContain('super-secret-password');
    expect(lines[0]).not.toContain('taskflow_session=secret');
  });
});

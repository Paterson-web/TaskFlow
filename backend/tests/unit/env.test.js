const { loadConfig, getConfig, resetConfigCache } = require('../../src/config/env');

describe('config/env', () => {
  const validEnv = {
    NODE_ENV: 'production',
    PORT: '4000',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/taskflow',
    JWT_SECRET: '0123456789abcdef0123456789abcdef',
    COOKIE_SECURE: 'false',
    LOG_LEVEL: 'warn',
    APP_VERSION: 'sha-abc1234',
  };

  afterEach(() => {
    resetConfigCache();
  });

  test('charge une configuration valide et applique les transformations', () => {
    const cfg = loadConfig(validEnv);
    expect(cfg).toEqual({
      nodeEnv: 'production',
      port: 4000,
      databaseUrl: 'postgresql://user:pass@localhost:5432/taskflow',
      jwtSecret: '0123456789abcdef0123456789abcdef',
      cookieSecure: false,
      logLevel: 'warn',
      appVersion: 'sha-abc1234',
    });
  });

  test('applique les valeurs par défaut attendues', () => {
    const cfg = loadConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/taskflow',
      JWT_SECRET: '0123456789abcdef0123456789abcdef',
    });
    expect(cfg.nodeEnv).toBe('development');
    expect(cfg.port).toBe(3000);
    expect(cfg.cookieSecure).toBe(false);
    expect(cfg.logLevel).toBe('info');
    expect(cfg.appVersion).toBe('local');
  });

  test('COOKIE_SECURE vaut true par défaut en production', () => {
    const cfg = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/taskflow',
      JWT_SECRET: '0123456789abcdef0123456789abcdef',
    });
    expect(cfg.cookieSecure).toBe(true);
  });

  test('refuse un JWT_SECRET de moins de 32 caractères', () => {
    expect(() =>
      loadConfig({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/taskflow',
        JWT_SECRET: 'trop-court',
      })
    ).toThrow(/JWT_SECRET/);
  });

  test('refuse un DATABASE_URL absent', () => {
    expect(() =>
      loadConfig({
        JWT_SECRET: '0123456789abcdef0123456789abcdef',
      })
    ).toThrow(/DATABASE_URL/);
  });

  test('getConfig met en cache la configuration', () => {
    const prevDb = process.env.DATABASE_URL;
    const prevJwt = process.env.JWT_SECRET;
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/taskflow';
    process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
    resetConfigCache();

    const first = getConfig();
    const second = getConfig();
    expect(first).toBe(second);

    process.env.DATABASE_URL = prevDb;
    process.env.JWT_SECRET = prevJwt;
  });
});

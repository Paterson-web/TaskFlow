const { createShutdownHandler } = require('../../src/utils/shutdown');

describe('utils/shutdown (ENF-05)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test('ferme le serveur HTTP et le pool PostgreSQL proprement sur SIGTERM', async () => {
    const server = {
      close: jest.fn((cb) => cb()),
      closeIdleConnections: jest.fn(),
    };
    const closePool = jest.fn().mockResolvedValue(undefined);
    const logger = { info: jest.fn(), error: jest.fn() };
    const exit = jest.fn();

    const shutdown = createShutdownHandler({ server, closePool, logger, exit });
    shutdown('SIGTERM');
    shutdown('SIGTERM'); // un second signal doit être ignoré

    await new Promise((r) => setImmediate(r));

    expect(logger.info).toHaveBeenCalledWith({ signal: 'SIGTERM' }, 'arrêt demandé');
    expect(server.closeIdleConnections).toHaveBeenCalledTimes(1);
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(closePool).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  test('sort en erreur si closePool échoue', async () => {
    const server = {
      close: jest.fn((cb) => cb()),
    };
    const closePool = jest.fn().mockRejectedValue(new Error('pool failure'));
    const logger = { info: jest.fn(), error: jest.fn() };
    const exit = jest.fn();

    const shutdown = createShutdownHandler({ server, closePool, logger, exit });
    shutdown('SIGINT');

    await new Promise((r) => setImmediate(r));

    expect(logger.error).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('force la sortie après expiration du délai si server.close bloque', () => {
    jest.useFakeTimers();
    const server = {
      close: jest.fn(), // ne rappelle jamais le callback
    };
    const closePool = jest.fn();
    const logger = { info: jest.fn(), error: jest.fn() };
    const exit = jest.fn();

    const shutdown = createShutdownHandler({
      server,
      closePool,
      logger,
      exit,
      timeoutMs: 10_000,
    });
    shutdown('SIGTERM');
    jest.advanceTimersByTime(10_000);

    expect(exit).toHaveBeenCalledWith(1);
  });
});

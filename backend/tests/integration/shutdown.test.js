const { spawn } = require('node:child_process');
const path = require('node:path');

describe('Integration — Arrêt gracieux (SIGTERM)', () => {
  test('server.js démarre et s arrête proprement avec code 0 sur SIGTERM', (done) => {
    const serverPath = path.resolve(__dirname, '../../src/server.js');
    const child = spawn(process.execPath, [serverPath], {
      env: {
        ...process.env,
        PORT: '45123',
        LOG_LEVEL: 'info',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let sentSignal = false;

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (!sentSignal && stdout.includes('serveur TaskFlow démarré')) {
        sentSignal = true;
        child.kill('SIGTERM');
      }
    });

    child.on('exit', (code, signal) => {
      expect(sentSignal).toBe(true);
      expect(signal).toBeNull();
      expect(code).toBe(0);
      expect(stdout).toContain('arrêt demandé');
      done();
    });
  }, 10_000);
});

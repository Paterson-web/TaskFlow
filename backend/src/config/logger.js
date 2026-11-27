const pino = require('pino');
const { getConfig } = require('./env');

const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
];

/**
 * Construit un logger Pino JSON avec expurgation des champs sensibles.
 * @param {object} [options]
 * @param {import('stream').Writable} [destination]
 */
function createLogger(options = {}, destination) {
  const level = options.level || getConfig().logLevel;
  const pinoOptions = {
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    base: { service: 'taskflow-backend' },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...options,
  };

  return destination ? pino(pinoOptions, destination) : pino(pinoOptions);
}

const logger = createLogger();

module.exports = {
  createLogger,
  logger,
  REDACT_PATHS,
};

const { z } = require('zod');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est requis'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit contenir au moins 32 caractères'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((val, ctx) => {
      if (val === undefined) {
        return ctx;
      }
      return val === 'true';
    }),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  APP_VERSION: z.string().min(1).default('local'),
});

/**
 * Valide et normalise les variables d'environnement avec Zod.
 * @param {NodeJS.ProcessEnv} rawEnv
 */
function loadConfig(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuration d'environnement invalide : ${details}`);
  }

  const data = parsed.data;
  const cookieSecure =
    typeof data.COOKIE_SECURE === 'boolean' ? data.COOKIE_SECURE : data.NODE_ENV === 'production';

  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    databaseUrl: data.DATABASE_URL,
    jwtSecret: data.JWT_SECRET,
    cookieSecure,
    logLevel: data.NODE_ENV === 'test' && !rawEnv.LOG_LEVEL ? 'silent' : data.LOG_LEVEL,
    appVersion: data.APP_VERSION,
  });
}

let cachedConfig = null;

function getConfig() {
  if (!cachedConfig) {
    cachedConfig = loadConfig(process.env);
  }
  return cachedConfig;
}

function resetConfigCache() {
  cachedConfig = null;
}

module.exports = {
  loadConfig,
  getConfig,
  resetConfigCache,
};

const { ZodError } = require('zod');
const { logger } = require('../config/logger');
const { AppError, NotFoundError } = require('../utils/errors');

function notFound(_req, _res, next) {
  next(NotFoundError('Ressource introuvable.'));
}

function errorHandler(err, req, res, _next) {
  const log = req.log || logger;

  if (err instanceof AppError) {
    const payload = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    if (err.details) {
      payload.error.details = err.details;
    }
    return res.status(err.statusCode).json(payload);
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Données invalides.',
        details: err.issues.map((issue) => ({
          field: issue.path.join('.'),
          issue: issue.code,
        })),
      },
    });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Corps JSON mal formé.',
      },
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Corps de requête trop volumineux (limite 10 Ko).',
      },
    });
  }

  log.error({ err }, 'Erreur interne non gérée');
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Erreur interne du serveur.',
    },
  });
}

module.exports = {
  notFound,
  errorHandler,
};

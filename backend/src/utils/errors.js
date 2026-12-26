class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const createError = (statusCode, code) => (message, details) =>
  new AppError(statusCode, code, message, details);

module.exports = {
  AppError,
  ValidationError: createError(400, 'VALIDATION_ERROR'),
  UnauthenticatedError: createError(401, 'UNAUTHENTICATED'),
  ForbiddenError: createError(403, 'FORBIDDEN'),
  NotFoundError: createError(404, 'NOT_FOUND'),
  ConflictError: createError(409, 'CONFLICT'),
  RateLimitedError: createError(429, 'RATE_LIMITED'),
  ServiceUnavailableError: createError(503, 'UNAVAILABLE'),
};

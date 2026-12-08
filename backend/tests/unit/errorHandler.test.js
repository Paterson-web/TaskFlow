const { z } = require('zod');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://u:p@localhost:5432/db';
process.env.JWT_SECRET = process.env.JWT_SECRET || '0123456789abcdef0123456789abcdef';

const {
  AppError,
  ValidationError,
  UnauthenticatedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  RateLimitedError,
  ServiceUnavailableError,
} = require('../../src/utils/errors');
const { notFound, errorHandler } = require('../../src/middlewares/errorHandler');
const requestId = require('../../src/middlewares/requestId');

function mockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('middlewares/errorHandler & utils/errors', () => {
  test('les fabriques AppError utilisent les codes HTTP et stables attendus', () => {
    expect(ValidationError('bad', [{ field: 'x', issue: 'required' }])).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(UnauthenticatedError('no auth').statusCode).toBe(401);
    expect(ForbiddenError('denied').statusCode).toBe(403);
    expect(NotFoundError('missing').statusCode).toBe(404);
    expect(ConflictError('dup').statusCode).toBe(409);
    expect(RateLimitedError('slow').statusCode).toBe(429);
    expect(ServiceUnavailableError('down').statusCode).toBe(503);
  });

  test('notFound transmet une NotFoundError', () => {
    const next = jest.fn();
    notFound({}, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
  });

  test('errorHandler formate AppError avec détails', () => {
    const res = mockRes();
    const err = ValidationError('Titre invalide', [{ field: 'title', issue: 'too_short' }]);
    errorHandler(err, {}, res, jest.fn());
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Titre invalide',
        details: [{ field: 'title', issue: 'too_short' }],
      },
    });
  });

  test('errorHandler formate ZodError en 400 VALIDATION_ERROR', () => {
    const res = mockRes();
    const result = z.object({ title: z.string().min(3) }).safeParse({ title: 'a' });
    errorHandler(result.error, {}, res, jest.fn());
    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].field).toBe('title');
  });

  test('errorHandler gère JSON mal formé et corps trop volumineux', () => {
    const resParse = mockRes();
    errorHandler({ type: 'entity.parse.failed' }, {}, resParse, jest.fn());
    expect(resParse.statusCode).toBe(400);
    expect(resParse.body.error.code).toBe('VALIDATION_ERROR');

    const resLarge = mockRes();
    errorHandler({ type: 'entity.too.large' }, {}, resLarge, jest.fn());
    expect(resLarge.statusCode).toBe(413);
    expect(resLarge.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('errorHandler masque les détails techniques des erreurs internes 500', () => {
    const res = mockRes();
    const fakeLog = { error: jest.fn() };
    errorHandler(new Error('secret db string'), { log: fakeLog }, res, jest.fn());
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Erreur interne du serveur.',
      },
    });
    expect(fakeLog.error).toHaveBeenCalledTimes(1);
  });
});

describe('middlewares/requestId', () => {
  test('propage un X-Request-Id valide et génère un UUID sinon', () => {
    const res1 = mockRes();
    const req1 = { get: () => 'trace-abc_123' };
    const next1 = jest.fn();
    requestId(req1, res1, next1);
    expect(req1.id).toBe('trace-abc_123');
    expect(res1.getHeader('x-request-id')).toBe('trace-abc_123');
    expect(next1).toHaveBeenCalled();

    const res2 = mockRes();
    const req2 = { get: () => 'invalid header with spaces!' };
    const next2 = jest.fn();
    requestId(req2, res2, next2);
    expect(req2.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res2.getHeader('x-request-id')).toBe(req2.id);
    expect(next2).toHaveBeenCalled();
  });
});

const crypto = require('node:crypto');
const { logger } = require('../config/logger');

const SAFE_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  const id = incoming && SAFE_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  req.log = logger.child({ requestId: id });
  next();
}

module.exports = requestId;

const db = require('../config/db');
const { getConfig } = require('../config/env');

async function getHealth(req, res) {
  const { appVersion } = getConfig();
  const uptime = Math.floor(process.uptime());

  try {
    await db.checkConnection();
    return res.status(200).json({
      status: 'ok',
      db: 'up',
      version: appVersion,
      uptime,
    });
  } catch (err) {
    if (req.log) {
      req.log.warn({ err }, 'Échec du contrôle de santé PostgreSQL');
    }
    return res.status(503).json({
      status: 'degraded',
      db: 'down',
      version: appVersion,
      uptime,
    });
  }
}

module.exports = {
  getHealth,
};

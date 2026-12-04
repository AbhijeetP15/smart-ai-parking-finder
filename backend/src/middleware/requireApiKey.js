const crypto = require('crypto');

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Protects write routes. If no API key is configured, writes are disabled.
 * Clients send the key as `x-api-key` or `Authorization: Bearer <key>`.
 */
function requireApiKey(apiKey) {
  return (req, res, next) => {
    if (!apiKey) {
      return res.status(403).json({ error: 'Write access is disabled on this server' });
    }
    const header = req.get('x-api-key') || (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!header || !safeEqual(header, apiKey)) {
      return res.status(401).json({ error: 'Missing or invalid API key' });
    }
    next();
  };
}

module.exports = { requireApiKey };

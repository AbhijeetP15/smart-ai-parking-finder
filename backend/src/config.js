require('dotenv').config();

const DEFAULT_LOCATION = { lat: 33.4242, lng: -111.9281 }; // ASU Tempe

// "a.com,https://*-preview.vercel.app" -> ['a.com', /^https:\/\/[a-z0-9-]*-preview\.vercel\.app$/]
function parseOrigins(value) {
  if (!value || value === '*') return '*';
  return value.split(',').map(s => s.trim()).filter(Boolean).map(origin => {
    if (!origin.includes('*')) return origin;
    const escaped = origin.split('*').map(part => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('[a-z0-9-]*');
    return new RegExp(`^${escaped}$`);
  });
}

module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/smart_parking',
  corsOrigin: parseOrigins(process.env.CORS_ORIGIN),
  // Write routes (POST/PUT) are disabled unless an API key is configured.
  apiKey: process.env.API_KEY || null,
  simulate: process.env.SIMULATE !== 'false',
  defaultLocation: DEFAULT_LOCATION,
  parseOrigins
};

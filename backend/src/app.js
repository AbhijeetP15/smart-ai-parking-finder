const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createParkingLotsRouter } = require('./routes/parkingLots');

function createApp(deps) {
  const { models, config } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render/Vercel proxies
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/', (req, res) =>
    res.json({
      name: 'Smart Parking Finder API',
      status: 'ok',
      endpoints: ['/health', '/api/parking-lots/real?lat=&lng=&radius=', '/api/parking-lots', '/api/stats']
    })
  );
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false
  }));

  app.use('/api/parking-lots', createParkingLotsRouter(deps));

  app.get('/api/stats', async (req, res, next) => {
    try {
      const lots = await models.ParkingLot.find();
      const totalSpots = lots.reduce((s, l) => s + l.totalSpots, 0);
      const totalAvailable = lots.reduce((s, l) => s + l.availableSpots, 0);
      const avgOccupancy = totalSpots ? ((totalSpots - totalAvailable) / totalSpots) * 100 : 0;
      res.json({
        totalParkingLots: lots.length,
        totalSpots,
        totalAvailable,
        avgOccupancy: Math.round(avgOccupancy * 10) / 10
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.name === 'ValidationError' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message });
  });

  return app;
}

module.exports = { createApp };

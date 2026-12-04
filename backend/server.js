const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const config = require('./src/config');
const models = require('./src/models');
const { createApp } = require('./src/app');
const { createPredictor } = require('./src/services/predictor');
const { createOverpassClient } = require('./src/services/overpass');
const { startSimulator } = require('./src/jobs/simulator');
const { seedDatabase } = require('./src/seed');

async function main() {
  const predictor = createPredictor(models);
  const overpass = createOverpassClient();

  // App is created before io so the HTTP server can be shared; io is attached after.
  const deps = { models, predictor, overpass, io: null, config };
  const app = createApp(deps);
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: config.corsOrigin, methods: ['GET', 'POST'] } });
  deps.io = io;

  io.on('connection', socket => {
    socket.on('subscribe', lotId => socket.join(`lot-${lotId}`));
    socket.on('unsubscribe', lotId => socket.leave(`lot-${lotId}`));
  });

  await mongoose.connect(config.mongoUri);
  console.log('Connected to MongoDB');
  await seedDatabase(models);

  if (config.simulate) startSimulator({ models, predictor, io });

  server.listen(config.port, () => {
    console.log(`Smart Parking API listening on http://localhost:${config.port}`);
    if (!config.apiKey) console.log('API_KEY not set: write routes are disabled');
  });

  const shutdown = async () => {
    io.close();
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

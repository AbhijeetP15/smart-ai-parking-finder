const mongoose = require('mongoose');
const { createApp } = require('../src/app');

// Minimal in-memory stand-ins for the Mongoose models used by the routes.
function fakeModels(initialLots = []) {
  const lots = initialLots.map(l => makeLot(l));

  function makeLot(data) {
    const lot = {
      _id: data._id || new mongoose.Types.ObjectId(),
      lastUpdate: new Date(),
      sensors: [],
      ...data
    };
    lot.save = async () => lot;
    return lot;
  }

  const ParkingLot = {
    find: async () => lots,
    findById: async id => lots.find(l => String(l._id) === String(id)) || null,
    create: async data => { const l = makeLot(data); lots.push(l); return l; },
    countDocuments: async () => lots.length
  };
  const query = rows => ({ sort: () => ({ limit: async () => rows }) });
  const HistoricalData = { find: () => query([]), create: async () => ({}) };
  const PredictionCache = { findOne: async () => null, create: async () => ({}) };

  return { ParkingLot, HistoricalData, PredictionCache, lots };
}

function buildApp(overrides = {}) {
  const models = overrides.models || fakeModels(overrides.lots);
  const deps = {
    models,
    predictor: overrides.predictor || {
      predictAvailability: async () => ({ predictedSpots: 10, confidence: 80 }),
      recordCurrentState: async () => {}
    },
    overpass: overrides.overpass || { findLots: async () => [], findLotById: async () => null },
    io: overrides.io || { emit: jest.fn() },
    config: {
      corsOrigin: '*',
      apiKey: 'apiKey' in overrides ? overrides.apiKey : 'test-key',
      defaultLocation: { lat: 33.4242, lng: -111.9281 }
    }
  };
  return { app: createApp(deps), deps };
}

module.exports = { fakeModels, buildApp };

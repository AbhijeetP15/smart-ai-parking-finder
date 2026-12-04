const express = require('express');
const mongoose = require('mongoose');
const { num, collect, badRequest, validateLotBody } = require('../middleware/validate');
const { requireApiKey } = require('../middleware/requireApiKey');

const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function toDto(lot, prediction) {
  return {
    id: String(lot._id),
    name: lot.name,
    totalSpots: lot.totalSpots,
    availableSpots: lot.availableSpots,
    location: { lat: lot.location.lat, lng: lot.location.lng },
    lastUpdate: lot.lastUpdate,
    predictedAvailability: prediction?.predictedSpots ?? lot.availableSpots,
    confidence: prediction?.confidence ?? 50,
    simulated: true, // seeded demo lots are driven by the simulator job
    source: 'demo'
  };
}

function createParkingLotsRouter(deps) {
  // io is read lazily: the Socket.io server is attached after the app is created
  const { models, predictor, overpass, config } = deps;
  const { ParkingLot, HistoricalData, PredictionCache } = models;
  const router = express.Router();
  const writeGuard = requireApiKey(config.apiKey);

  async function cachedPrediction(lot) {
    const cached = await PredictionCache.findOne({
      parkingLotId: lot._id,
      predictedFor: { $gte: new Date(Date.now() + 25 * 60000) }
    });
    if (cached) return { predictedSpots: cached.predictedSpots, confidence: cached.confidence };

    const prediction = await predictor.predictAvailability(lot._id, 30);
    await PredictionCache.create({
      parkingLotId: lot._id,
      ...prediction,
      predictedFor: new Date(Date.now() + 30 * 60000)
    });
    return prediction;
  }

  function requireObjectId(req, res, next) {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Parking lot not found' });
    }
    next();
  }

  // ----- Demo lots (MongoDB) -----
  router.get('/', asyncHandler(async (req, res) => {
    const lots = await ParkingLot.find();
    const result = await Promise.all(lots.map(async lot => toDto(lot, await cachedPrediction(lot))));
    res.json(result);
  }));

  // ----- Real lots (OpenStreetMap) -----
  router.get('/real', asyncHandler(async (req, res) => {
    const { values, errors } = collect({
      lat: num(req.query.lat, { name: 'lat', min: -90, max: 90, fallback: config.defaultLocation.lat }),
      lng: num(req.query.lng, { name: 'lng', min: -180, max: 180, fallback: config.defaultLocation.lng }),
      radius: num(req.query.radius, { name: 'radius', min: 100, max: 20000, integer: true, fallback: 5000 })
    });
    if (errors.length) return badRequest(res, errors);

    try {
      const lots = await overpass.findLots(values);
      res.json(lots);
    } catch (err) {
      console.error('[overpass] lookup failed:', err.message);
      res.status(503).json({
        error: 'Parking data is temporarily unavailable',
        message: 'OpenStreetMap could not be reached. Please try again in a minute.'
      });
    }
  }));

  router.get('/real/:id', asyncHandler(async (req, res) => {
    res.json(await overpass.findLotById(req.params.id));
  }));

  router.get('/:id', requireObjectId, asyncHandler(async (req, res) => {
    const lot = await ParkingLot.findById(req.params.id);
    if (!lot) return res.status(404).json({ error: 'Parking lot not found' });
    const prediction = await predictor.predictAvailability(lot._id, 30);
    res.json({ ...toDto(lot, prediction), sensors: lot.sensors });
  }));

  router.get('/:id/predict', requireObjectId, asyncHandler(async (req, res) => {
    const { values, errors } = collect({
      minutes: num(req.query.minutes, { name: 'minutes', min: 5, max: 24 * 60, integer: true, fallback: 30 })
    });
    if (errors.length) return badRequest(res, errors);
    const prediction = await predictor.predictAvailability(req.params.id, values.minutes);
    res.json({ ...prediction, predictedFor: new Date(Date.now() + values.minutes * 60000) });
  }));

  router.get('/:id/history', requireObjectId, asyncHandler(async (req, res) => {
    const { values, errors } = collect({
      limit: num(req.query.limit, { name: 'limit', min: 1, max: 500, integer: true, fallback: 100 })
    });
    if (errors.length) return badRequest(res, errors);
    const history = await HistoricalData.find({ parkingLotId: req.params.id })
      .sort({ timestamp: -1 }).limit(values.limit);
    res.json(history);
  }));

  // ----- Writes (API key required) -----
  router.post('/', writeGuard, asyncHandler(async (req, res) => {
    const { values, errors } = validateLotBody(req.body);
    if (errors.length) return badRequest(res, errors);
    const lot = await ParkingLot.create(values);
    res.status(201).json(toDto(lot));
  }));

  router.put('/:id', writeGuard, requireObjectId, asyncHandler(async (req, res) => {
    const { values, errors } = validateLotBody(req.body, { partial: true });
    if (errors.length) return badRequest(res, errors);

    const lot = await ParkingLot.findById(req.params.id);
    if (!lot) return res.status(404).json({ error: 'Parking lot not found' });

    Object.assign(lot, values, { lastUpdate: new Date() });
    if (lot.availableSpots > lot.totalSpots) {
      return badRequest(res, ['availableSpots cannot exceed totalSpots']);
    }
    await lot.save();
    await predictor.recordCurrentState(lot);

    deps.io?.emit('parking-update', {
      lotId: String(lot._id),
      availableSpots: lot.availableSpots,
      timestamp: lot.lastUpdate
    });
    res.json(toDto(lot));
  }));

  return router;
}

module.exports = { createParkingLotsRouter, toDto };

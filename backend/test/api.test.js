const request = require('supertest');
const mongoose = require('mongoose');
const { buildApp } = require('./helpers');

const demoLot = () => ({
  _id: new mongoose.Types.ObjectId(),
  name: 'Lot A',
  totalSpots: 100,
  availableSpots: 40,
  location: { lat: 33.42, lng: -111.93 }
});

describe('root', () => {
  it('describes the API instead of 404ing', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Smart Parking Finder API');
  });
});

describe('health', () => {
  it('responds ok', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('GET /api/parking-lots/real', () => {
  it('passes validated coordinates to the OSM client', async () => {
    const findLots = jest.fn().mockResolvedValue([{ id: 'osm-1' }]);
    const { app } = buildApp({ overpass: { findLots } });
    const res = await request(app).get('/api/parking-lots/real?lat=40.7&lng=-74&radius=2000');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 'osm-1' }]);
    expect(findLots).toHaveBeenCalledWith({ lat: 40.7, lng: -74, radius: 2000 });
  });

  it('uses defaults when no coordinates are given', async () => {
    const findLots = jest.fn().mockResolvedValue([]);
    const { app } = buildApp({ overpass: { findLots } });
    await request(app).get('/api/parking-lots/real');
    expect(findLots).toHaveBeenCalledWith({ lat: 33.4242, lng: -111.9281, radius: 5000 });
  });

  it('accepts lat/lng of 0 instead of replacing them with defaults', async () => {
    const findLots = jest.fn().mockResolvedValue([]);
    const { app } = buildApp({ overpass: { findLots } });
    await request(app).get('/api/parking-lots/real?lat=0&lng=0');
    expect(findLots).toHaveBeenCalledWith({ lat: 0, lng: 0, radius: 5000 });
  });

  it.each([
    ['lat=91', 'lat'],
    ['lng=abc', 'lng'],
    ['radius=999999', 'radius']
  ])('rejects %s', async (qs, field) => {
    const { app } = buildApp();
    const res = await request(app).get(`/api/parking-lots/real?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.details.join(' ')).toContain(field);
  });

  it('returns 503 when OpenStreetMap is unreachable', async () => {
    const { app } = buildApp({ overpass: { findLots: jest.fn().mockRejectedValue(new Error('timeout')) } });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/parking-lots/real');
    expect(res.status).toBe(503);
  });
});

describe('GET /api/parking-lots/real/:id', () => {
  it('returns 400 for a malformed id from the OSM client', async () => {
    const err = Object.assign(new Error('Invalid OpenStreetMap id'), { status: 400 });
    const { app } = buildApp({ overpass: { findLotById: jest.fn().mockRejectedValue(err) } });
    const res = await request(app).get('/api/parking-lots/real/osm-abc');
    expect(res.status).toBe(400);
  });
});

describe('demo lots', () => {
  it('lists lots with predictions', async () => {
    const lot = demoLot();
    const { app } = buildApp({ lots: [lot] });
    const res = await request(app).get('/api/parking-lots');
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ id: String(lot._id), predictedAvailability: 10, confidence: 80 });
  });

  it('returns 404 (not 500) for a non-ObjectId id', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/api/parking-lots/osm-123');
    expect(res.status).toBe(404);
  });
});

describe('write routes', () => {
  const body = { name: 'New Lot', totalSpots: 50, availableSpots: 20, location: { lat: 1, lng: 2 } };

  it('are disabled when no API key is configured', async () => {
    const { app } = buildApp({ apiKey: null });
    const res = await request(app).post('/api/parking-lots').send(body);
    expect(res.status).toBe(403);
  });

  it('reject a missing or wrong key', async () => {
    const { app } = buildApp();
    expect((await request(app).post('/api/parking-lots').send(body)).status).toBe(401);
    expect((await request(app).post('/api/parking-lots').set('x-api-key', 'nope').send(body)).status).toBe(401);
  });

  it('create a lot with a valid key', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/parking-lots').set('x-api-key', 'test-key').send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'New Lot', totalSpots: 50 });
  });

  it('accept a Bearer token', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/parking-lots').set('Authorization', 'Bearer test-key').send(body);
    expect(res.status).toBe(201);
  });

  it('validate the body', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/parking-lots').set('x-api-key', 'test-key')
      .send({ ...body, availableSpots: 500 });
    expect(res.status).toBe(400);
    expect(res.body.details).toContain('availableSpots cannot exceed totalSpots');
  });

  it('update a lot and broadcast the change', async () => {
    const lot = demoLot();
    const { app, deps } = buildApp({ lots: [lot] });
    const res = await request(app).put(`/api/parking-lots/${lot._id}`)
      .set('x-api-key', 'test-key').send({ availableSpots: 7 });
    expect(res.status).toBe(200);
    expect(res.body.availableSpots).toBe(7);
    expect(deps.io.emit).toHaveBeenCalledWith('parking-update', expect.objectContaining({ availableSpots: 7 }));
  });

  it('refuse an update that exceeds capacity', async () => {
    const lot = demoLot();
    const { app } = buildApp({ lots: [lot] });
    const res = await request(app).put(`/api/parking-lots/${lot._id}`)
      .set('x-api-key', 'test-key').send({ availableSpots: 101 });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/stats', () => {
  it('does not divide by zero with no lots', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/api/stats');
    expect(res.body).toEqual({ totalParkingLots: 0, totalSpots: 0, totalAvailable: 0, avgOccupancy: 0 });
  });
});

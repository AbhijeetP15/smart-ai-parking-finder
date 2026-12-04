const { computePrediction } = require('../src/services/predictor');
const { estimateLot, typicalOccupancy } = require('../src/services/estimator');
const { OVERPASS_MIRRORS, createOverpassClient, mapElementToLot, parseOsmId, TtlCache } = require('../src/services/overpass');

describe('computePrediction', () => {
  const lot = { totalSpots: 100, availableSpots: 50 };

  it('falls back to current availability with low confidence when there is no history', () => {
    expect(computePrediction(lot, [])).toEqual({ predictedSpots: 50, confidence: 50 });
  });

  it('stays within 0..totalSpots', () => {
    const p = computePrediction({ totalSpots: 10, availableSpots: 10 }, [10, 10, 10], [10, 0]);
    expect(p.predictedSpots).toBeGreaterThanOrEqual(0);
    expect(p.predictedSpots).toBeLessThanOrEqual(10);
  });

  it('gives higher confidence to consistent history than to noisy history', () => {
    const steady = computePrediction(lot, Array(10).fill(40));
    const noisy = computePrediction(lot, [0, 100, 5, 95, 10, 90, 0, 100, 5, 95]);
    expect(steady.confidence).toBeGreaterThan(noisy.confidence);
  });

  it('handles short recent windows without NaN', () => {
    const p = computePrediction(lot, [40, 42], [45, 40, 38]);
    expect(Number.isFinite(p.predictedSpots)).toBe(true);
  });
});

describe('estimateLot', () => {
  const noon = new Date('2026-12-02T12:00:00');

  it('is deterministic for the same lot and time', () => {
    expect(estimateLot('osm-1', 100, noon)).toEqual(estimateLot('osm-1', 100, noon));
  });

  it('respects known capacity and stays in range', () => {
    const e = estimateLot('osm-2', 120, noon);
    expect(e.totalSpots).toBe(120);
    expect(e.capacityKnown).toBe(true);
    expect(e.availableSpots).toBeGreaterThanOrEqual(0);
    expect(e.availableSpots).toBeLessThanOrEqual(120);
  });

  it('lowers confidence when capacity is unknown', () => {
    expect(estimateLot('osm-3', null, noon).confidence).toBeLessThan(estimateLot('osm-3', 80, noon).confidence);
  });

  it('models busier middays than nights', () => {
    expect(typicalOccupancy(new Date('2026-12-02T11:00:00'))).toBeGreaterThan(typicalOccupancy(new Date('2026-12-02T03:00:00')));
  });
});

describe('overpass mapping', () => {
  it('maps a way with a center and tags', () => {
    const lot = mapElementToLot({
      id: 42, type: 'way', center: { lat: 1, lon: 2 },
      tags: { name: 'Garage', capacity: '300', fee: 'yes', parking: 'multi-storey' }
    });
    expect(lot).toMatchObject({
      id: 'osm-42', name: 'Garage', totalSpots: 300, location: { lat: 1, lng: 2 },
      simulated: true, details: { fee: 'yes', type: 'multi-storey' }
    });
  });

  it('drops elements without coordinates', () => {
    expect(mapElementToLot({ id: 1, tags: {} })).toBeNull();
  });

  it('only accepts numeric ids', () => {
    expect(parseOsmId('osm-123')).toBe('123');
    expect(parseOsmId('123')).toBe('123');
    expect(parseOsmId('1);out;')).toBeNull();
  });
});

describe('createOverpassClient', () => {
  const element = { id: 7, lat: 1, lon: 2, tags: { name: 'Lot 7' } };

  it('retries the next mirror and caches area results', async () => {
    const post = jest.fn()
      .mockRejectedValueOnce(new Error('504'))
      .mockResolvedValue({ data: { elements: [element] } });
    const client = createOverpassClient({ http: { post }, mirrors: ['a', 'b'], sleep: async () => {} });

    const lots = await client.findLots({ lat: 1, lng: 2, radius: 1000 });
    expect(lots.map(l => l.id)).toEqual(['osm-7']);
    expect(post.mock.calls.map(c => c[0])).toEqual(['a', 'b']);

    await client.findLots({ lat: 1, lng: 2, radius: 1000 });
    expect(post).toHaveBeenCalledTimes(2); // second call served from cache

    // lot detail served from the element cache, no extra request
    expect((await client.findLotById('osm-7')).name).toBe('Lot 7');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('identifies the app to Overpass (anonymous requests get HTTP 406)', async () => {
    const post = jest.fn().mockResolvedValue({ data: { elements: [] } });
    const client = createOverpassClient({ http: { post }, mirrors: ['a'], sleep: async () => {} });
    await client.findLots({ lat: 1, lng: 2, radius: 1000 });
    const headers = post.mock.calls[0][2].headers;
    expect(headers['User-Agent']).toMatch(/^SmartParkingFinder\//);
    expect(headers.Referer).toMatch(/^https:\/\//);
  });

  it('treats a non-JSON response as a failure and tries the next mirror', async () => {
    const post = jest.fn()
      .mockResolvedValueOnce({ data: '<html>rate limited</html>' })
      .mockResolvedValue({ data: { elements: [element] } });
    const client = createOverpassClient({ http: { post }, mirrors: ['a', 'b'], sleep: async () => {} });
    expect((await client.findLots({ lat: 1, lng: 2, radius: 1000 })).length).toBe(1);
  });

  it('throws after all attempts fail', async () => {
    const post = jest.fn().mockRejectedValue(new Error('down'));
    const client = createOverpassClient({ http: { post }, attempts: 2, sleep: async () => {} });
    await expect(client.findLots({ lat: 1, lng: 2, radius: 1000 })).rejects.toThrow('down');
  });

  it('404s for an unknown id', async () => {
    const post = jest.fn().mockResolvedValue({ data: { elements: [] } });
    const client = createOverpassClient({ http: { post }, sleep: async () => {} });
    await expect(client.findLotById('osm-9')).rejects.toMatchObject({ status: 404 });
  });
});

it('does not use retired Overpass mirrors', () => {
  expect(OVERPASS_MIRRORS.join(' ')).not.toMatch(/kumi\.systems|openstreetmap\.ru/);
});

describe('TtlCache', () => {
  it('expires entries and evicts the oldest past max', () => {
    let t = 0;
    const c = new TtlCache({ ttlMs: 10, max: 2, now: () => t });
    c.set('a', 1); c.set('b', 2); c.set('c', 3);
    expect(c.get('a')).toBeUndefined();
    expect(c.get('c')).toBe(3);
    t = 11;
    expect(c.get('c')).toBeUndefined();
  });
});

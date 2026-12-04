const axios = require('axios');
const { estimateLot } = require('./estimator');

// Public instances listed on https://wiki.openstreetmap.org/wiki/Overpass_API
// (overpass.kumi.systems moved to overpass.private.coffee). OVERPASS_URL overrides.
const OVERPASS_MIRRORS = process.env.OVERPASS_URL
  ? process.env.OVERPASS_URL.split(',').map(s => s.trim()).filter(Boolean)
  : [
      'https://overpass.private.coffee/api/interpreter',
      'https://overpass-api.de/api/interpreter',
      'https://maps.vk.com/osm/tools/overpass/api/interpreter'
    ];

// Overpass instances reject anonymous clients (HTTP 406) since April 2026:
// identify the app with a User-Agent and Referer.
const APP_URL = process.env.APP_URL || 'https://smart-ai-parking-finder.vercel.app';
const REQUEST_HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded',
  Accept: 'application/json',
  'User-Agent': `SmartParkingFinder/2.0 (+${APP_URL})`,
  Referer: APP_URL
};

const MAX_RESULTS = 60;

function buildAreaQuery({ lat, lng, radius }) {
  return `
    [out:json][timeout:25];
    (
      node["amenity"="parking"](around:${radius},${lat},${lng});
      way["amenity"="parking"](around:${radius},${lat},${lng});
      relation["amenity"="parking"](around:${radius},${lat},${lng});
    );
    out center tags;
  `;
}

function parseOsmId(input) {
  const raw = String(input).replace(/^osm-/, '');
  if (!/^\d{1,15}$/.test(raw)) return null; // only digits: never interpolate user text into a query
  return raw;
}

function buildIdQuery(numericId) {
  return `
    [out:json][timeout:25];
    ( node(id:${numericId}); way(id:${numericId}); relation(id:${numericId}); );
    out center tags;
  `;
}

function describeAccess(tags = {}) {
  if (tags.access && ['private', 'no', 'customers', 'permit'].includes(tags.access)) return tags.access;
  return 'public';
}

function mapElementToLot(el, now = new Date()) {
  const tags = el.tags || {};
  const id = `osm-${el.id}`;
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat == null || lng == null) return null;

  const capacity = parseInt(tags.capacity, 10);
  const est = estimateLot(id, Number.isFinite(capacity) ? capacity : null, now);

  return {
    id,
    name: tags.name || tags.operator || (tags.parking === 'multi-storey' ? 'Parking garage' : 'Parking lot'),
    ...est,
    location: { lat, lng },
    lastUpdate: now.toISOString(),
    simulated: true,
    source: 'openstreetmap',
    details: {
      type: tags.parking || null,          // surface, multi-storey, underground, street_side...
      fee: tags.fee || null,               // yes / no
      access: describeAccess(tags),
      operator: tags.operator || null,
      openingHours: tags.opening_hours || null,
      wheelchair: tags['capacity:disabled'] ? Number(tags['capacity:disabled']) || null : null
    }
  };
}

function mapElements(elements, now = new Date()) {
  return elements
    .map(el => mapElementToLot(el, now))
    .filter(Boolean)
    .slice(0, MAX_RESULTS);
}

class TtlCache {
  constructor({ ttlMs, max = 100, now = () => Date.now() }) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
    this.map = new Map();
  }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.ts > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { value, ts: this.now() });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}

function createOverpassClient({
  http = axios,
  mirrors = OVERPASS_MIRRORS,
  attempts = mirrors.length,
  timeoutMs = 20000,
  sleep = ms => new Promise(r => setTimeout(r, ms))
} = {}) {
  // Raw OSM elements are cached; availability is re-estimated on each read
  const areaCache = new TtlCache({ ttlMs: 10 * 60 * 1000, max: 50 });
  const elementCache = new TtlCache({ ttlMs: 60 * 60 * 1000, max: 2000 });

  async function call(query) {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      const url = mirrors[i % mirrors.length];
      try {
        const resp = await http.post(url, `data=${encodeURIComponent(query)}`, {
          headers: REQUEST_HEADERS,
          timeout: timeoutMs
        });
        if (!resp.data || !Array.isArray(resp.data.elements)) {
          throw new Error('Unexpected Overpass response');
        }
        return resp.data;
      } catch (err) {
        lastErr = err;
        console.warn(`[overpass] ${url} failed: ${err.response?.status || ''} ${err.message}`);
        if (i < attempts - 1) await sleep(500 * 2 ** i);
      }
    }
    throw lastErr || new Error('Overpass unavailable');
  }

  async function findLots({ lat, lng, radius }) {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)},${radius}`;
    let elements = areaCache.get(key);
    if (!elements) {
      const data = await call(buildAreaQuery({ lat, lng, radius }));
      elements = data?.elements ?? [];
      areaCache.set(key, elements);
      for (const el of elements) elementCache.set(`osm-${el.id}`, el);
    }
    return mapElements(elements);
  }

  async function findLotById(input) {
    const numericId = parseOsmId(input);
    if (!numericId) {
      const err = new Error('Invalid OpenStreetMap id');
      err.status = 400;
      throw err;
    }
    let el = elementCache.get(`osm-${numericId}`);
    if (!el) {
      const data = await call(buildIdQuery(numericId));
      el = (data?.elements ?? []).find(e => String(e.id) === numericId);
      if (el) elementCache.set(`osm-${numericId}`, el);
    }
    const lot = el && mapElementToLot(el);
    if (!lot) {
      const err = new Error('OpenStreetMap lot not found');
      err.status = 404;
      throw err;
    }
    return lot;
  }

  return { findLots, findLotById };
}

module.exports = { REQUEST_HEADERS, OVERPASS_MIRRORS, createOverpassClient, mapElementToLot, mapElements, parseOsmId, buildAreaQuery, TtlCache };

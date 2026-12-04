// OpenStreetMap knows where lots are (and sometimes their capacity), but not how
// full they are. This module produces a *modelled* estimate that is stable for a
// given lot and time of day, instead of a random number on every request.

function hashString(str) {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// 0..1 pseudo-random value derived from a seed string
function seeded(seed) {
  return hashString(seed) / 0xffffffff;
}

/**
 * Typical occupancy (0..1) for a weekday hour. Peaks late morning and early
 * afternoon, quiet overnight, lighter on weekends.
 */
function typicalOccupancy(date) {
  const h = date.getHours() + date.getMinutes() / 60;
  const day = date.getDay();
  const weekend = day === 0 || day === 6;
  const morning = Math.exp(-((h - 11) ** 2) / 8);
  const afternoon = Math.exp(-((h - 15) ** 2) / 10);
  const base = 0.15 + 0.7 * Math.max(morning, afternoon);
  return weekend ? base * 0.6 : base;
}

/**
 * Estimate availability for an OSM lot.
 * @param {string} id          stable lot id, e.g. "osm-123"
 * @param {number|null} capacity  capacity from OSM tags, if any
 * @param {Date} now
 */
function estimateLot(id, capacity, now = new Date(), minutesAhead = 30) {
  const capacityKnown = Number.isFinite(capacity) && capacity > 0;
  const totalSpots = capacityKnown ? capacity : 40 + Math.round(seeded(`${id}:cap`) * 160);

  // Each lot gets its own popularity bias (-0.15..+0.15)
  const bias = (seeded(`${id}:bias`) - 0.5) * 0.3;
  // Small wobble that changes every 15 minutes, so the numbers feel live but stable
  const bucket = Math.floor(now.getTime() / (15 * 60000));
  const wobble = (seeded(`${id}:${bucket}`) - 0.5) * 0.1;

  const occ = t => Math.min(0.98, Math.max(0.02, typicalOccupancy(t) + bias + wobble));

  const availableSpots = Math.round(totalSpots * (1 - occ(now)));
  const later = new Date(now.getTime() + minutesAhead * 60000);
  const predictedAvailability = Math.round(totalSpots * (1 - occ(later)));

  return {
    totalSpots,
    availableSpots,
    predictedAvailability,
    // Honest confidence: these are modelled numbers, lower still without real capacity
    confidence: capacityKnown ? 60 : 45,
    capacityKnown
  };
}

module.exports = { estimateLot, typicalOccupancy, hashString };

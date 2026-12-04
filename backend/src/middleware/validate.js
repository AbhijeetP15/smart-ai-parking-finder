// Small, dependency-free validators. Each returns { value } or { error }.

function num(raw, { name, min, max, integer = false, fallback }) {
  if (raw === undefined || raw === '') {
    return fallback === undefined ? { error: `${name} is required` } : { value: fallback };
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) {
    return { error: `${name} must be ${integer ? 'an integer' : 'a number'}` };
  }
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    return { error: `${name} must be between ${min} and ${max}` };
  }
  return { value };
}

function collect(checks) {
  const values = {};
  const errors = [];
  for (const [key, result] of Object.entries(checks)) {
    if (result.error) errors.push(result.error);
    else values[key] = result.value;
  }
  return { values, errors };
}

function badRequest(res, errors) {
  return res.status(400).json({ error: 'Invalid request', details: errors });
}

function validateLotBody(body, { partial = false } = {}) {
  const errors = [];
  const out = {};
  const b = body || {};

  if (!partial || b.name !== undefined) {
    if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) {
      errors.push('name must be a non-empty string (max 120 chars)');
    } else out.name = b.name.trim();
  }
  if (!partial || b.totalSpots !== undefined) {
    const r = num(b.totalSpots, { name: 'totalSpots', min: 1, max: 100000, integer: true });
    r.error ? errors.push(r.error) : (out.totalSpots = r.value);
  }
  if (!partial || b.availableSpots !== undefined) {
    const r = num(b.availableSpots, { name: 'availableSpots', min: 0, max: 100000, integer: true });
    r.error ? errors.push(r.error) : (out.availableSpots = r.value);
  }
  if (out.totalSpots !== undefined && out.availableSpots !== undefined && out.availableSpots > out.totalSpots) {
    errors.push('availableSpots cannot exceed totalSpots');
  }
  if (!partial || b.location !== undefined) {
    const lat = num(b.location?.lat, { name: 'location.lat', min: -90, max: 90 });
    const lng = num(b.location?.lng, { name: 'location.lng', min: -180, max: 180 });
    if (lat.error) errors.push(lat.error);
    if (lng.error) errors.push(lng.error);
    if (!lat.error && !lng.error) out.location = { lat: lat.value, lng: lng.value };
  }
  if (b.sensors !== undefined) {
    if (!Array.isArray(b.sensors) || b.sensors.length > 5000) errors.push('sensors must be an array');
    else {
      out.sensors = b.sensors.map(s => ({
        spotId: String(s?.spotId ?? ''),
        isOccupied: Boolean(s?.isOccupied),
        lastUpdate: new Date()
      }));
    }
  }
  return { values: out, errors };
}

module.exports = { num, collect, badRequest, validateLotBody };

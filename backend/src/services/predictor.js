// Availability prediction for lots that have recorded history (Mongo lots).

const avg = arr => arr.reduce((s, v) => s + v, 0) / arr.length;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Pure prediction step.
 * @param {object} lot        { totalSpots, availableSpots }
 * @param {number[]} pattern  availableSpots at the same weekday + hour (most recent first)
 * @param {number[]} recent   latest availableSpots readings (most recent first)
 */
function computePrediction(lot, pattern, recent = []) {
  if (!pattern.length) {
    // No history yet: best guess is "about the same as now", with low confidence.
    return { predictedSpots: lot.availableSpots, confidence: 50 };
  }

  const patternAvg = avg(pattern);

  // Trend: newer half of recent readings vs older half
  let trend = 0;
  if (recent.length >= 2) {
    const mid = Math.floor(recent.length / 2);
    trend = avg(recent.slice(0, mid)) - avg(recent.slice(mid));
  }

  const raw = patternAvg * 0.6 + lot.availableSpots * 0.4 + trend * 0.5;
  const predictedSpots = Math.round(clamp(raw, 0, lot.totalSpots));

  const stdDev = Math.sqrt(avg(pattern.map(v => (v - patternAvg) ** 2)));
  // Fewer samples or more spread => lower confidence
  const sampleFactor = Math.min(1, pattern.length / 10);
  const spreadPenalty = (stdDev / lot.totalSpots) * 100;
  const confidence = Math.round(clamp((95 - spreadPenalty) * (0.6 + 0.4 * sampleFactor), 40, 95));

  return { predictedSpots, confidence };
}

function createPredictor({ ParkingLot, HistoricalData }) {
  async function predictAvailability(parkingLotId, minutesAhead = 30) {
    const lot = await ParkingLot.findById(parkingLotId);
    if (!lot) {
      const err = new Error('Parking lot not found');
      err.status = 404;
      throw err;
    }

    const target = new Date(Date.now() + minutesAhead * 60000);
    const [pattern, recent] = await Promise.all([
      HistoricalData.find({ parkingLotId, dayOfWeek: target.getDay(), hour: target.getHours() })
        .sort({ timestamp: -1 }).limit(20),
      HistoricalData.find({ parkingLotId }).sort({ timestamp: -1 }).limit(6)
    ]);

    return computePrediction(
      lot,
      pattern.map(r => r.availableSpots),
      recent.map(r => r.availableSpots)
    );
  }

  async function recordCurrentState(lot) {
    const now = new Date();
    await HistoricalData.create({
      parkingLotId: lot._id,
      timestamp: now,
      availableSpots: lot.availableSpots,
      occupancyRate: ((lot.totalSpots - lot.availableSpots) / lot.totalSpots) * 100,
      dayOfWeek: now.getDay(),
      hour: now.getHours()
    });
  }

  return { predictAvailability, recordCurrentState };
}

module.exports = { computePrediction, createPredictor };

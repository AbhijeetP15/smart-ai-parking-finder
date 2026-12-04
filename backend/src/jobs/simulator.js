// Drives the seeded demo lots so the real-time (Socket.io) path has something to show.
function startSimulator({ models, predictor, io, intervalMs = 30000 }) {
  const { ParkingLot } = models;
  const timer = setInterval(async () => {
    try {
      const lots = await ParkingLot.find();
      for (const lot of lots) {
        const change = Math.floor(Math.random() * 7) - 3;
        lot.availableSpots = Math.max(0, Math.min(lot.totalSpots, lot.availableSpots + change));
        lot.lastUpdate = new Date();
        await lot.save();
        if (Math.random() < 0.17) await predictor.recordCurrentState(lot);
        io.emit('parking-update', {
          lotId: String(lot._id),
          availableSpots: lot.availableSpots,
          timestamp: lot.lastUpdate
        });
      }
    } catch (err) {
      console.error('[simulator] update failed:', err.message);
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = { startSimulator };

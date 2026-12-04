const DEMO_LOTS = [
  { name: 'North Campus Lot A', totalSpots: 150, availableSpots: 45, location: { lat: 33.4242, lng: -111.9281 } },
  { name: 'South Campus Lot B', totalSpots: 200, availableSpots: 12, location: { lat: 33.4225, lng: -111.9265 } },
  { name: 'Engineering Building Lot', totalSpots: 80, availableSpots: 65, location: { lat: 33.4258, lng: -111.9298 } },
  { name: 'Student Center Garage', totalSpots: 300, availableSpots: 5, location: { lat: 33.4210, lng: -111.9250 } }
];

async function seedDatabase({ ParkingLot, HistoricalData }) {
  if (await ParkingLot.countDocuments()) return false;

  const lots = await ParkingLot.insertMany(DEMO_LOTS);
  const now = Date.now();
  const history = [];
  for (const lot of lots) {
    for (let i = 0; i < 7 * 48; i++) { // one week, every 30 minutes
      const ts = new Date(now - i * 30 * 60000);
      const occ = 0.6 + Math.sin((ts.getHours() / 24) * Math.PI * 2) * 0.3;
      history.push({
        parkingLotId: lot._id,
        timestamp: ts,
        availableSpots: Math.floor(lot.totalSpots * (1 - occ)),
        occupancyRate: occ * 100,
        dayOfWeek: ts.getDay(),
        hour: ts.getHours()
      });
    }
  }
  await HistoricalData.insertMany(history);
  console.log(`Seeded ${lots.length} demo lots with ${history.length} history records`);
  return true;
}

module.exports = { seedDatabase, DEMO_LOTS };

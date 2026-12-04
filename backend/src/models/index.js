const mongoose = require('mongoose');

const parkingLotSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  totalSpots: { type: Number, required: true, min: 1 },
  availableSpots: { type: Number, required: true, min: 0 },
  location: {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 }
  },
  sensors: [{
    spotId: String,
    isOccupied: Boolean,
    lastUpdate: Date
  }],
  lastUpdate: { type: Date, default: Date.now }
});

const historicalDataSchema = new mongoose.Schema({
  parkingLotId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingLot' },
  timestamp: { type: Date, required: true },
  availableSpots: { type: Number, required: true },
  occupancyRate: { type: Number, required: true },
  dayOfWeek: { type: Number, required: true },
  hour: { type: Number, required: true },
  isHoliday: { type: Boolean, default: false }
});
historicalDataSchema.index({ parkingLotId: 1, dayOfWeek: 1, hour: 1, timestamp: -1 });
historicalDataSchema.index({ parkingLotId: 1, timestamp: -1 });

const predictionCacheSchema = new mongoose.Schema({
  parkingLotId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingLot' },
  predictedSpots: { type: Number, required: true },
  confidence: { type: Number, required: true },
  predictedFor: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now, expires: 300 }
});

module.exports = {
  ParkingLot: mongoose.models.ParkingLot || mongoose.model('ParkingLot', parkingLotSchema),
  HistoricalData: mongoose.models.HistoricalData || mongoose.model('HistoricalData', historicalDataSchema),
  PredictionCache: mongoose.models.PredictionCache || mongoose.model('PredictionCache', predictionCacheSchema)
};

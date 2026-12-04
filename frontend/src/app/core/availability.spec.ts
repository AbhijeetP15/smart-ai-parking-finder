import { availabilityStatus, directionsUrl, occupancyPercent, trend } from './availability';

describe('availability helpers', () => {
  it('computes occupancy and handles zero capacity', () => {
    expect(occupancyPercent({ totalSpots: 200, availableSpots: 50 })).toBe(75);
    expect(occupancyPercent({ totalSpots: 0, availableSpots: 0 })).toBe(0);
  });

  it('maps occupancy to a status', () => {
    expect(availabilityStatus({ totalSpots: 100, availableSpots: 80 })).toBe('available');
    expect(availabilityStatus({ totalSpots: 100, availableSpots: 40 })).toBe('moderate');
    expect(availabilityStatus({ totalSpots: 100, availableSpots: 5 })).toBe('full');
  });

  it('ignores tiny changes when computing the trend', () => {
    expect(trend({ totalSpots: 100, availableSpots: 50, predictedAvailability: 52 })).toBe('steady');
    expect(trend({ totalSpots: 100, availableSpots: 50, predictedAvailability: 70 })).toBe('up');
    expect(trend({ totalSpots: 100, availableSpots: 50, predictedAvailability: 30 })).toBe('down');
  });

  it('builds a Google Maps directions link', () => {
    expect(directionsUrl({ location: { lat: 1.5, lng: -2 } })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=1.5,-2',
    );
  });
});

import { distanceKm, formatDistance, milesToMeters } from './geo';

describe('geo helpers', () => {
  it('computes great-circle distance', () => {
    // Phoenix Sky Harbor -> ASU Tempe is roughly 7.8 km
    const km = distanceKm({ lat: 33.4342, lng: -112.0116 }, { lat: 33.4242, lng: -111.9281 });
    expect(km).toBeGreaterThan(7);
    expect(km).toBeLessThan(8.5);
  });

  it('converts miles to metres', () => {
    expect(milesToMeters(1)).toBe(1609);
  });

  it('formats short and long distances', () => {
    expect(formatDistance(0.05)).toBe('264 ft');
    expect(formatDistance(1.234)).toBe('1.2 mi');
    expect(formatDistance(12.6)).toBe('13 mi');
    expect(formatDistance(undefined)).toBe('');
  });
});

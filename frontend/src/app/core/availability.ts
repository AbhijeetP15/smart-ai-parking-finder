import { AvailabilityStatus, ParkingLot } from './models';

export function occupancyPercent(lot: Pick<ParkingLot, 'totalSpots' | 'availableSpots'>): number {
  if (!lot.totalSpots) return 0;
  return Math.round(((lot.totalSpots - lot.availableSpots) / lot.totalSpots) * 100);
}

export function availabilityStatus(lot: Pick<ParkingLot, 'totalSpots' | 'availableSpots'>): AvailabilityStatus {
  const occ = occupancyPercent(lot);
  if (occ < 50) return 'available';
  if (occ < 80) return 'moderate';
  return 'full';
}

export const STATUS_LABEL: Record<AvailabilityStatus, string> = {
  available: 'Plenty of space',
  moderate: 'Filling up',
  full: 'Nearly full',
};

export type Trend = 'up' | 'down' | 'steady';

/** Change in available spots over the prediction window. */
export function trend(lot: Pick<ParkingLot, 'availableSpots' | 'predictedAvailability' | 'totalSpots'>): Trend {
  const diff = lot.predictedAvailability - lot.availableSpots;
  const threshold = Math.max(2, lot.totalSpots * 0.05);
  if (diff > threshold) return 'up';
  if (diff < -threshold) return 'down';
  return 'steady';
}

export function trendMessage(t: Trend): string {
  switch (t) {
    case 'up':
      return 'More spots expected to open up in the next 30 minutes.';
    case 'down':
      return 'Spots are filling up. Try to arrive soon.';
    default:
      return 'Availability should stay about the same for the next 30 minutes.';
  }
}

export function directionsUrl(lot: Pick<ParkingLot, 'location'>): string {
  const { lat, lng } = lot.location;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

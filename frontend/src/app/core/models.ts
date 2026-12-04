export interface LatLng {
  lat: number;
  lng: number;
}

export interface LotDetails {
  type: string | null;
  fee: string | null;
  access: string;
  operator: string | null;
  openingHours: string | null;
  wheelchair: number | null;
}

export interface ParkingLot {
  id: string;
  name: string;
  totalSpots: number;
  availableSpots: number;
  predictedAvailability: number;
  confidence: number;
  location: LatLng;
  lastUpdate: string;
  /** true when availability is modelled rather than measured */
  simulated?: boolean;
  capacityKnown?: boolean;
  source?: 'openstreetmap' | 'demo';
  details?: LotDetails;
}

export type AvailabilityStatus = 'available' | 'moderate' | 'full';

export interface ApiError {
  error: string;
  message?: string;
  details?: string[];
}

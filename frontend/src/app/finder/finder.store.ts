import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subscription, timer } from 'rxjs';
import { availabilityStatus, occupancyPercent } from '../core/availability';
import { distanceMiles, milesToMeters } from '../core/geo';
import { AvailabilityStatus, LatLng, ParkingLot } from '../core/models';
import { ParkingApiService } from '../core/parking-api.service';

export const DEFAULT_CENTER: LatLng = { lat: 33.4242, lng: -111.9281 }; // ASU Tempe
export const RADIUS_OPTIONS_MI = [0.5, 1, 2, 3, 5] as const;
export type SortKey = 'distance' | 'available';
export type StatusFilter = 'all' | AvailabilityStatus;

export interface LotView extends ParkingLot {
  distanceMi: number;
  occupancy: number;
  status: AvailabilityStatus;
}

/** Shared state for the finder page (signals). Root-provided so the detail page can reuse loaded lots. */
@Injectable({ providedIn: 'root' })
export class FinderStore {
  private readonly api = inject(ParkingApiService);
  private request?: Subscription;
  private slowTimer?: Subscription;

  // --- search inputs ---
  readonly center = signal<LatLng>(DEFAULT_CENTER);
  readonly centerLabel = signal('Arizona State University, Tempe');
  readonly radiusMi = signal<number>(2);
  readonly userLocation = signal<LatLng | null>(null);

  // --- results ---
  readonly lots = signal<ParkingLot[]>([]);
  readonly loading = signal(false);
  readonly slow = signal(false); // backend is probably cold-starting
  readonly error = signal<string | null>(null);
  readonly lastLoaded = signal<Date | null>(null);

  // --- filters / selection ---
  readonly statusFilter = signal<StatusFilter>('all');
  readonly freeOnly = signal(false);
  readonly query = signal('');
  readonly sort = signal<SortKey>('distance');
  readonly selectedId = signal<string | null>(null);

  /** Distances are measured from the user if known, else the search centre. */
  readonly origin = computed(() => this.userLocation() ?? this.center());

  readonly lotViews = computed<LotView[]>(() => {
    const origin = this.origin();
    return this.lots().map((lot) => ({
      ...lot,
      distanceMi: distanceMiles(origin, lot.location),
      occupancy: occupancyPercent(lot),
      status: availabilityStatus(lot),
    }));
  });

  readonly visibleLots = computed<LotView[]>(() => {
    const status = this.statusFilter();
    const q = this.query().trim().toLowerCase();
    const freeOnly = this.freeOnly();
    const list = this.lotViews().filter(
      (lot) =>
        (status === 'all' || lot.status === status) &&
        (!freeOnly || lot.details?.fee === 'no') &&
        (!q || lot.name.toLowerCase().includes(q)),
    );
    const sort = this.sort();
    return list.sort((a, b) =>
      sort === 'available' ? b.availableSpots - a.availableSpots : a.distanceMi - b.distanceMi,
    );
  });

  readonly selectedLot = computed(
    () => this.lotViews().find((l) => l.id === this.selectedId()) ?? null,
  );

  readonly summary = computed(() => {
    const lots = this.visibleLots();
    const total = lots.reduce((s, l) => s + l.totalSpots, 0);
    const available = lots.reduce((s, l) => s + l.availableSpots, 0);
    return {
      count: lots.length,
      available,
      occupancy: total ? Math.round(((total - available) / total) * 100) : 0,
    };
  });

  readonly hasActiveFilters = computed(
    () => this.statusFilter() !== 'all' || this.freeOnly() || this.query().trim() !== '',
  );

  load(): void {
    this.request?.unsubscribe();
    this.slowTimer?.unsubscribe();
    this.loading.set(true);
    this.slow.set(false);
    this.error.set(null);
    this.slowTimer = timer(6000).subscribe(() => this.slow.set(true));

    this.request = this.api.findLots(this.center(), milesToMeters(this.radiusMi())).subscribe({
      next: (lots) => {
        this.lots.set(lots);
        this.lastLoaded.set(new Date());
        if (!lots.some((l) => l.id === this.selectedId())) this.selectedId.set(null);
        this.finish();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(describeError(err));
        this.finish();
      },
    });
  }

  searchAt(center: LatLng, label: string): void {
    this.center.set(center);
    this.centerLabel.set(label);
    this.load();
  }

  setRadius(miles: number): void {
    this.radiusMi.set(miles);
    this.load();
  }

  clearFilters(): void {
    this.statusFilter.set('all');
    this.freeOnly.set(false);
    this.query.set('');
  }

  private finish(): void {
    this.loading.set(false);
    this.slow.set(false);
    this.slowTimer?.unsubscribe();
  }
}

export function describeError(err: HttpErrorResponse): string {
  if (err.status === 0) return "Can't reach the parking server. Check your connection and try again.";
  if (err.status === 503) return 'Map data is temporarily unavailable. Please try again in a minute.';
  if (err.status === 429) return 'Too many searches. Wait a moment and try again.';
  if (err.status === 400) return 'That search area is not valid. Try a smaller radius.';
  return 'Something went wrong loading parking lots. Please try again.';
}

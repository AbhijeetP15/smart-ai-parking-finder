import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  STATUS_LABEL,
  availabilityStatus,
  directionsUrl,
  occupancyPercent,
  trend,
  trendMessage,
} from '../core/availability';
import { distanceMiles, formatDistance } from '../core/geo';
import { ParkingLot } from '../core/models';
import { ParkingApiService } from '../core/parking-api.service';
import { FinderStore, LotView } from '../finder/finder.store';
import { LotMap } from '../finder/lot-map';
import { AvailabilityBar } from '../shared/availability-bar';

@Component({
  selector: 'app-lot-detail-page',
  imports: [RouterLink, DatePipe, LotMap, AvailabilityBar],
  templateUrl: './lot-detail.page.html',
  styleUrl: './lot-detail.page.css',
})
export class LotDetailPage implements OnInit {
  /** Route param, bound via withComponentInputBinding() */
  readonly id = input.required<string>();

  private readonly api = inject(ParkingApiService);
  private readonly store = inject(FinderStore);

  protected readonly lot = signal<ParkingLot | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly view = computed<LotView | null>(() => {
    const lot = this.lot();
    if (!lot) return null;
    return {
      ...lot,
      distanceMi: distanceMiles(this.store.origin(), lot.location),
      occupancy: occupancyPercent(lot),
      status: availabilityStatus(lot),
    };
  });

  protected readonly statusLabel = STATUS_LABEL;
  protected readonly trend = trend;
  protected readonly trendMessage = trendMessage;
  protected readonly directionsUrl = directionsUrl;
  protected readonly formatDistance = formatDistance;

  ngOnInit(): void {
    // Show what we already have instantly, then refresh from the API
    const cached = this.store.lots().find((l) => l.id === this.id());
    if (cached) {
      this.lot.set(cached);
      this.loading.set(false);
    }
    this.api.getLot(this.id()).subscribe({
      next: (lot) => {
        this.lot.set(lot);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (!this.lot()) {
          this.error.set(
            err.status === 404 || err.status === 400
              ? "We couldn't find that parking lot."
              : "Couldn't load this lot right now. Please try again.",
          );
        }
      },
    });
  }

  protected accessLabel(access: string | undefined): string {
    switch (access) {
      case 'private':
      case 'no':
        return 'Private';
      case 'customers':
        return 'Customers only';
      case 'permit':
        return 'Permit required';
      default:
        return 'Public';
    }
  }

  protected typeLabel(type: string | null | undefined): string {
    if (!type) return 'Parking lot';
    const labels: Record<string, string> = {
      surface: 'Surface lot',
      'multi-storey': 'Parking garage',
      underground: 'Underground garage',
      street_side: 'Street-side parking',
      rooftop: 'Rooftop parking',
    };
    return labels[type] ?? type.replace(/[_-]/g, ' ');
  }
}

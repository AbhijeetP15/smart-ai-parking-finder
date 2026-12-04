import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { STATUS_LABEL, directionsUrl, trend, trendMessage } from '../core/availability';
import { formatDistance } from '../core/geo';
import { GeocodingService, Place } from '../core/geocoding.service';
import { LatLng } from '../core/models';
import { AvailabilityBar } from '../shared/availability-bar';
import { FinderStore, LotView, RADIUS_OPTIONS_MI, SortKey, StatusFilter } from './finder.store';
import { LotMap } from './lot-map';

const AUTO_REFRESH_MS = 5 * 60 * 1000;

@Component({
  selector: 'app-finder-page',
  imports: [FormsModule, RouterLink, DatePipe, LotMap, AvailabilityBar],
  templateUrl: './finder.page.html',
  styleUrl: './finder.page.css',
})
export class FinderPage implements OnInit, OnDestroy {
  protected readonly store = inject(FinderStore);
  private readonly geocoder = inject(GeocodingService);

  protected readonly radiusOptions = RADIUS_OPTIONS_MI;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly formatDistance = formatDistance;
  protected readonly directionsUrl = directionsUrl;
  protected readonly trend = trend;
  protected readonly trendMessage = trendMessage;

  protected readonly placeQuery = signal('');
  protected readonly places = signal<Place[]>([]);
  protected readonly searching = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly locating = signal(false);
  protected readonly view = signal<'map' | 'list'>('map'); // mobile only

  protected readonly statusFilters: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'available', label: 'Plenty' },
    { value: 'moderate', label: 'Filling up' },
    { value: 'full', label: 'Nearly full' },
  ];

  private refresh?: Subscription;

  ngOnInit(): void {
    if (!this.store.lastLoaded()) this.store.load();
    this.refresh = interval(AUTO_REFRESH_MS).subscribe(() => {
      if (!this.store.loading()) this.store.load();
    });
  }

  ngOnDestroy(): void {
    this.refresh?.unsubscribe();
  }

  protected searchPlace(): void {
    const q = this.placeQuery().trim();
    if (!q || this.searching()) return;
    this.searching.set(true);
    this.notice.set(null);
    this.geocoder.search(q).subscribe({
      next: (results) => {
        this.searching.set(false);
        if (!results.length) {
          this.notice.set(`No places found for "${q}".`);
        } else if (results.length === 1) {
          this.pickPlace(results[0]);
        } else {
          this.places.set(results);
        }
      },
      error: () => {
        this.searching.set(false);
        this.notice.set('Place search is unavailable right now.');
      },
    });
  }

  protected pickPlace(place: Place): void {
    this.places.set([]);
    this.placeQuery.set(shortLabel(place.label));
    this.store.searchAt(place, shortLabel(place.label));
  }

  protected useMyLocation(): void {
    if (!('geolocation' in navigator)) {
      this.notice.set("Your browser doesn't support location.");
      return;
    }
    this.locating.set(true);
    this.notice.set(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.locating.set(false);
        const here: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        this.store.userLocation.set(here);
        this.store.searchAt(here, 'Your location');
      },
      (err) => {
        this.locating.set(false);
        this.notice.set(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. You can search for a place instead.'
            : "Couldn't get your location. Try searching for a place instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  protected onAreaSearch(center: LatLng): void {
    this.store.searchAt(center, 'Map area');
  }

  protected select(lot: LotView): void {
    this.store.selectedId.set(lot.id);
    this.view.set('map'); // on phones, jump to the map to show the pin
  }

  protected onPinSelected(id: string): void {
    this.store.selectedId.set(id);
    // Scroll the matching card into view in the list
    queueMicrotask(() =>
      document.getElementById(`lot-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    );
  }

  protected setSort(value: string): void {
    this.store.sort.set(value as SortKey);
  }
}

function shortLabel(label: string): string {
  return label.split(',').slice(0, 2).join(',').trim();
}

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ParkingLot } from '../core/models';
import { DEFAULT_CENTER, FinderStore } from './finder.store';

function lot(id: string, available: number, total: number, lat: number, fee: string | null = null): ParkingLot {
  return {
    id,
    name: `Lot ${id}`,
    totalSpots: total,
    availableSpots: available,
    predictedAvailability: available,
    confidence: 60,
    location: { lat, lng: DEFAULT_CENTER.lng },
    lastUpdate: new Date().toISOString(),
    details: { type: null, fee, access: 'public', operator: null, openingHours: null, wheelchair: null },
  };
}

describe('FinderStore', () => {
  let store: FinderStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(FinderStore);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function respond(lots: ParkingLot[]) {
    const req = http.expectOne((r) => r.url.endsWith('/parking-lots/real'));
    req.flush(lots);
    return req;
  }

  it('requests lots around the centre with the radius in metres', () => {
    store.load();
    const req = respond([]);
    expect(req.request.params.get('lat')).toBe(DEFAULT_CENTER.lat.toFixed(5));
    expect(req.request.params.get('radius')).toBe('3219'); // 2 miles
    expect(store.loading()).toBe(false);
    expect(store.lastLoaded()).not.toBeNull();
  });

  it('sorts by distance by default and by free spots on request', () => {
    store.load();
    respond([lot('far', 90, 100, DEFAULT_CENTER.lat + 0.02), lot('near', 10, 100, DEFAULT_CENTER.lat + 0.001)]);
    expect(store.visibleLots().map((l) => l.id)).toEqual(['near', 'far']);
    store.sort.set('available');
    expect(store.visibleLots().map((l) => l.id)).toEqual(['far', 'near']);
  });

  it('filters by status, fee and name', () => {
    store.load();
    respond([
      lot('a', 90, 100, DEFAULT_CENTER.lat, 'no'),
      lot('b', 5, 100, DEFAULT_CENTER.lat, 'yes'),
      lot('c', 40, 100, DEFAULT_CENTER.lat),
    ]);
    store.statusFilter.set('full');
    expect(store.visibleLots().map((l) => l.id)).toEqual(['b']);
    store.statusFilter.set('all');
    store.freeOnly.set(true);
    expect(store.visibleLots().map((l) => l.id)).toEqual(['a']);
    store.freeOnly.set(false);
    store.query.set('lot c');
    expect(store.visibleLots().map((l) => l.id)).toEqual(['c']);
    expect(store.hasActiveFilters()).toBe(true);
    store.clearFilters();
    expect(store.visibleLots().length).toBe(3);
  });

  it('summarises visible lots', () => {
    store.load();
    respond([lot('a', 25, 100, DEFAULT_CENTER.lat), lot('b', 75, 100, DEFAULT_CENTER.lat)]);
    expect(store.summary()).toEqual({ count: 2, available: 100, occupancy: 50 });
  });

  it('clears a selection that is no longer in the results', () => {
    store.selectedId.set('gone');
    store.load();
    respond([lot('a', 1, 10, DEFAULT_CENTER.lat)]);
    expect(store.selectedId()).toBeNull();
  });

  it('shows a friendly message when the API is unavailable', () => {
    store.load();
    http.expectOne((r) => r.url.endsWith('/parking-lots/real')).flush(
      { error: 'down' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    expect(store.error()).toContain('temporarily unavailable');
    expect(store.loading()).toBe(false);
  });

  it('re-searches when the radius changes', () => {
    store.setRadius(5);
    const req = respond([]);
    expect(req.request.params.get('radius')).toBe('8047');
  });
});

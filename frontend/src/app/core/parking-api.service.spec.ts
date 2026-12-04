import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ParkingApiService } from './parking-api.service';

describe('ParkingApiService', () => {
  let api: ParkingApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ParkingApiService);
    http = TestBed.inject(HttpTestingController);
  });

  it('routes OpenStreetMap ids to the /real endpoint', () => {
    api.getLot('osm-123').subscribe();
    http.expectOne((r) => r.url.endsWith('/parking-lots/real/osm-123')).flush({});
  });

  it('routes demo ids to the regular endpoint', () => {
    api.getLot('64f0c2a1b2c3d4e5f6a7b8c9').subscribe();
    http.expectOne((r) => r.url.endsWith('/parking-lots/64f0c2a1b2c3d4e5f6a7b8c9')).flush({});
  });
});

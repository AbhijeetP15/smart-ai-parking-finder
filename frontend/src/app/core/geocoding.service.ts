import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { LatLng } from './models';

export interface Place extends LatLng {
  label: string;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

/**
 * Place search using OpenStreetMap Nominatim. Only call on explicit submit
 * (their usage policy allows ~1 request/second and no autocomplete).
 */
@Injectable({ providedIn: 'root' })
export class GeocodingService {
  private readonly http = inject(HttpClient);

  search(query: string): Observable<Place[]> {
    const params = new HttpParams().set('q', query).set('format', 'jsonv2').set('limit', '5');
    return this.http
      .get<NominatimResult[]>('https://nominatim.openstreetmap.org/search', { params })
      .pipe(
        map((results) =>
          results.map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), label: r.display_name })),
        ),
      );
  }
}

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LatLng, ParkingLot } from './models';

@Injectable({ providedIn: 'root' })
export class ParkingApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  /** Real parking lots from OpenStreetMap around a point. */
  findLots(center: LatLng, radiusMeters: number): Observable<ParkingLot[]> {
    const params = new HttpParams()
      .set('lat', center.lat.toFixed(5))
      .set('lng', center.lng.toFixed(5))
      .set('radius', String(Math.round(radiusMeters)));
    return this.http.get<ParkingLot[]>(`${this.baseUrl}/parking-lots/real`, { params });
  }

  getLot(id: string): Observable<ParkingLot> {
    const path = id.startsWith('osm-')
      ? `parking-lots/real/${encodeURIComponent(id)}`
      : `parking-lots/${encodeURIComponent(id)}`;
    return this.http.get<ParkingLot>(`${this.baseUrl}/${path}`);
  }
}

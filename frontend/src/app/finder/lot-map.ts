import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { KM_PER_MILE } from '../core/geo';
import { LatLng } from '../core/models';
import { LotView } from './finder.store';

/** Interactive Leaflet map: one coloured pin per lot showing its free spots. */
@Component({
  selector: 'app-lot-map',
  template: `
    <div #mapEl class="map" role="region" aria-label="Map of parking lots"></div>
    @if (moved()) {
      <button type="button" class="search-area btn btn--primary" (click)="searchHere()">
        Search this area
      </button>
    }
  `,
  styleUrl: './lot-map.css',
})
export class LotMap implements OnDestroy {
  readonly lots = input.required<LotView[]>();
  readonly selectedId = input<string | null>(null);
  readonly center = input.required<LatLng>();
  readonly radiusMi = input.required<number>();
  readonly userLocation = input<LatLng | null>(null);
  /** Show the "Search this area" button after the user pans the map. */
  readonly searchable = input(true);

  readonly lotSelected = output<string>();
  readonly areaSearch = output<LatLng>();

  protected readonly moved = signal(false);
  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('mapEl');
  private readonly ready = signal(false);

  private map?: L.Map;
  private markerLayer = L.layerGroup();
  private markers = new Map<string, L.Marker>();
  private radiusCircle?: L.Circle;
  private userMarker?: L.CircleMarker;
  private resizeObserver?: ResizeObserver;

  constructor() {
    afterNextRender(() => {
      const c = this.center();
      this.map = L.map(this.mapEl().nativeElement, { zoomControl: true }).setView([c.lat, c.lng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(this.map);
      this.markerLayer.addTo(this.map);
      // Only a user drag offers "Search this area" (fitBounds/resizes also fire move events)
      this.map.on('dragend', () => this.moved.set(this.searchable()));
      // Leaflet must re-measure when its container is resized or un-hidden (mobile view toggle)
      this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
      this.resizeObserver.observe(this.mapEl().nativeElement);
      this.ready.set(true);
    });

    // Re-centre and draw the search radius when the search changes
    effect(() => {
      const c = this.center();
      const radiusM = this.radiusMi() * KM_PER_MILE * 1000;
      if (!this.ready() || !this.map) return;
      this.radiusCircle?.remove();
      this.radiusCircle = L.circle([c.lat, c.lng], {
        radius: radiusM,
        color: '#0f766e',
        weight: 1,
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(this.map);
      this.map.fitBounds(this.radiusCircle.getBounds(), { padding: [12, 12] });
      this.moved.set(false);
    });

    // Draw / refresh lot pins
    effect(() => {
      const lots = this.lots();
      const selected = this.selectedId();
      if (!this.ready()) return;
      this.markerLayer.clearLayers();
      this.markers.clear();
      for (const lot of lots) {
        const marker = L.marker([lot.location.lat, lot.location.lng], {
          icon: pinIcon(lot, lot.id === selected),
          keyboard: true,
          title: lot.name, // set as an attribute, not HTML
          zIndexOffset: lot.id === selected ? 1000 : 0,
        });
        marker.on('click', () => this.lotSelected.emit(lot.id));
        marker.bindTooltip(tooltipEl(lot), { direction: 'top', offset: [0, -18] });
        marker.addTo(this.markerLayer);
        this.markers.set(lot.id, marker);
      }
    });

    // Bring the selected lot into view
    effect(() => {
      const id = this.selectedId();
      if (!this.ready() || !id || !this.map) return;
      const marker = this.markers.get(id);
      if (marker && !this.map.getBounds().pad(-0.1).contains(marker.getLatLng())) {
        this.map.panTo(marker.getLatLng());
      }
    });

    effect(() => {
      const loc = this.userLocation();
      if (!this.ready() || !this.map) return;
      this.userMarker?.remove();
      if (loc) {
        this.userMarker = L.circleMarker([loc.lat, loc.lng], {
          radius: 7,
          color: '#fff',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 1,
        })
          .bindTooltip('You are here')
          .addTo(this.map);
      }
    });
  }

  protected searchHere(): void {
    if (!this.map) return;
    const c = this.map.getCenter();
    this.moved.set(false);
    this.areaSearch.emit({ lat: c.lat, lng: c.lng });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }
}

function pinIcon(lot: LotView, selected: boolean): L.DivIcon {
  // Only numbers and fixed class names go into the HTML string
  const count = Math.max(0, Math.round(lot.availableSpots));
  return L.divIcon({
    className: '',
    html: `<span class="pin pin--${lot.status}${selected ? ' pin--selected' : ''}">${count}</span>`,
    iconSize: [40, 28],
    iconAnchor: [20, 28],
  });
}

function tooltipEl(lot: LotView): HTMLElement {
  const el = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = lot.name;
  const info = document.createElement('div');
  info.textContent = `${lot.availableSpots} of ${lot.totalSpots} free`;
  el.append(name, info);
  return el;
}

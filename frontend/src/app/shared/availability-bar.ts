import { Component, computed, input } from '@angular/core';
import { availabilityStatus, occupancyPercent } from '../core/availability';

/** Horizontal bar showing how full a lot is, coloured by status. */
@Component({
  selector: 'app-availability-bar',
  template: `
    <div
      class="track"
      role="meter"
      aria-label="Occupancy"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-valuenow]="occupancy()"
    >
      <div class="fill" [class]="'fill status-bg--' + status()" [style.width.%]="occupancy()"></div>
    </div>
  `,
  styles: `
    .track { height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
    .fill { height: 100%; border-radius: inherit; transition: width 300ms ease; }
  `,
})
export class AvailabilityBar {
  readonly totalSpots = input.required<number>();
  readonly availableSpots = input.required<number>();

  protected readonly occupancy = computed(() =>
    occupancyPercent({ totalSpots: this.totalSpots(), availableSpots: this.availableSpots() }),
  );
  protected readonly status = computed(() =>
    availabilityStatus({ totalSpots: this.totalSpots(), availableSpots: this.availableSpots() }),
  );
}

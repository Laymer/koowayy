import { Injectable, signal } from '@angular/core';
import { IDLE_NETWORK } from './energy-balance';
import { CityConditions, STANDARD_CITY } from './city-demand';

/** One set of meters for a linked pair. The mounted plant panel owns the only timer. */
export class NetworkMeters {
  readonly enabled = signal(false);
  readonly fraction = signal(0);
  lastTick = 0;
  readonly state = signal(IDLE_NETWORK);
  gridConnected = true;
  readonly dataCentreOn = signal(true);
  readonly workload = signal(80);
  readonly cityOn = signal(true);
  readonly automaticReserve = signal(true);
  readonly conditions = signal<CityConditions>(STANDARD_CITY);
}

/** Scoped to the explorer route. A different facility outside the pair starts a new session. */
@Injectable()
export class NetworkSession {
  meters = new NetworkMeters();
  private current?: string;
  private counterpart?: string;

  enter(id: string): void {
    if (this.current === id) return;
    const linked = this.counterpart === id;
    if (!linked && this.current) this.meters = new NetworkMeters();
    // Back can be pressed before the new scene delivers its own metadata.
    this.counterpart = linked ? this.current : undefined;
    this.current = id;
  }

  connect(id: string | undefined): void {
    this.counterpart = id;
  }
}

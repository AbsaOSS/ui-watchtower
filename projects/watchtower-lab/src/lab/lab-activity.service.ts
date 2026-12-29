import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  UwtTelemetryMonitor,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';

/** How many of the latest events are kept. */
const KEPT = 100;

/**
 * What the app handed to its destinations since the page loaded, newest
 * first, whichever page sent it: Explore shows it by concept, so moving
 * between Explore and the Workbench keeps it. Created by the shell as it
 * starts, so it misses nothing.
 */
@Injectable({ providedIn: 'root' })
export class LabActivity {
  readonly events = signal<readonly UwtTelemetryObservedEvent[]>([]);

  constructor() {
    inject(UwtTelemetryMonitor)
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) =>
        this.events.update((events) => [event, ...events].slice(0, KEPT))
      );
  }
}

import { computed, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  UwtTelemetryMonitor,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { LabReturnPage } from './lab-return-page';
import { LabRun } from './lab-run.service';
import { labArrivals, LabWire } from './lab-wire.service';
import { LabWorkspace } from './lab-workspace.service';

/** How many of the latest events are kept. */
const KEPT = 100;

/** An event the app handed over. */
export interface LabSentEvent {
  /** Its own: the library's `sequence` starts again with each page load. */
  id: number;
  event: UwtTelemetryObservedEvent;
  /** The lab page shown as it was sent, by its path. */
  page: string;
  /** What it was handed to: see `LabRun.destination`. */
  to: ReturnType<LabRun['destination']>;
}

/**
 * What the app handed to its destinations, newest first, whichever page sent
 * it: each page shows its own, and Explore its topic's. Kept for the tab, so
 * it is there after another page or a reload. Created by the shell as it
 * starts, so it misses nothing.
 */
@Injectable({ providedIn: 'root' })
export class LabActivity {
  private readonly wire = inject(LabWire);
  private readonly sent = inject(LabWorkspace).signal<readonly LabSentEvent[]>(
    'sent',
    []
  );

  readonly events = this.sent.asReadonly();

  /** Whether the mock backend has an event. */
  readonly arrived = computed(() =>
    labArrivals(this.wire.rum(), this.wire.custom(), this.wire.logs())
  );

  constructor() {
    const run = inject(LabRun);
    const shown = inject(LabReturnPage).page;
    inject(UwtTelemetryMonitor)
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) =>
        this.sent.update((sent) =>
          [
            {
              id: (sent[0]?.id ?? 0) + 1,
              event,
              page: shown().path,
              to: run.destination()
            },
            ...sent
          ].slice(0, KEPT)
        )
      );
  }

  clear(): void {
    this.sent.set([]);
  }
}

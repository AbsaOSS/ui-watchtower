import { inject, Injectable, signal } from '@angular/core';
import {
  UwtTelemetryError,
  UwtTelemetryMetadata,
  UwtTelemetrySink
} from '@absaoss-cps/ngx-ui-watchtower';
import { LabWorkspace } from './lab-workspace.service';

/**
 * The lab's sink: hands everything to the destination running now, which
 * starts again as its settings change. Who is signed in is known here, so
 * they stay signed in with the next one, and after a reload.
 */
@Injectable({ providedIn: 'root' })
export class LabSink extends UwtTelemetrySink {
  /** Who is signed in, by their id; `''` for nobody. */
  private readonly user = inject(LabWorkspace).signal('user', '');

  /** The one running; none before the library has started. */
  readonly destination = signal<UwtTelemetrySink | undefined>(undefined);

  use(destination: UwtTelemetrySink): void {
    this.destination.set(destination);
    if (this.user()) {
      destination.setUserId(this.user());
    }
  }

  record(
    eventType: string,
    payload: object,
    metadata?: UwtTelemetryMetadata
  ): void {
    this.destination()?.record(eventType, payload, metadata);
  }

  recordError(error: UwtTelemetryError, metadata?: UwtTelemetryMetadata): void {
    this.destination()?.recordError(error, metadata);
  }

  getSessionId(): string | undefined {
    return this.destination()?.getSessionId();
  }

  setUserId(userId: string | undefined): void {
    this.user.set(userId ?? '');
    this.destination()?.setUserId(userId);
  }

  getUserId(): string | undefined {
    return this.destination()?.getUserId();
  }

  flush(beacon?: boolean): void {
    this.destination()?.flush(beacon);
  }
}

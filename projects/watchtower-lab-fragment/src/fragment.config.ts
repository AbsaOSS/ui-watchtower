import {
  ApplicationConfig,
  provideZonelessChangeDetection
} from '@angular/core';
import { provideAnimations } from '@angular/platform-browser/animations';
import {
  UWT_BROADCAST_CHANNEL,
  UWT_DEFAULT_BROADCAST_CHANNEL,
  provideUwtTelemetry,
  provideUwtTelemetrySink,
  withBIEvents,
  withLogging,
  withScenarios
} from '@absaoss-cps/ngx-ui-watchtower';
import type { LabShared } from '../../watchtower-lab/src/lab/lab-channel';

/**
 * What the shell publishes on the top-level window for this tab: as a plain
 * iframe or a Web Fragment, the fragment shares the shell's origin, so
 * `window.top` reaches it. `undefined` on its own.
 */
function fromShell<K extends '__uwtTelemetryChannel' | '__labShared'>(
  key: K
): Window[K] | undefined {
  try {
    return window.top?.[key];
  } catch {
    return undefined;
  }
}

/** The settings the shell shares; none on its own. */
export const shared: Partial<LabShared> = fromShell('__labShared') ?? {};

/**
 * Its name, by how the shell embeds it, so that its events are told apart:
 * only the plain iframe loads this page by its own address. Short, with what
 * differs first, for the Event Inspector's narrow column.
 */
const application = location.pathname.startsWith('/fragment-frame')
  ? 'Iframe app'
  : 'Web Fragment app';

/**
 * The fragment: zoneless, and forwarding everything — events, log records,
 * identity — over the shell's channel, to the shell, which records it. It
 * must have the shell's event namespace, and turns off the features the shell
 * does, as the shell records whatever it is sent.
 */
export const fragmentConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideAnimations(),
    provideUwtTelemetry(
      {
        application,
        environment: 'lab',
        version: '1.0.0',
        eventNamespace: shared.eventNamespace
      },
      withScenarios(shared.scenarios),
      withBIEvents(shared.bi),
      withLogging({
        ...shared.logging,
        minLevel: 'log',
        mirrorErrorsToRum: true
      })
    ),
    provideUwtTelemetrySink('broadcast'),
    {
      provide: UWT_BROADCAST_CHANNEL,
      useFactory: () =>
        fromShell('__uwtTelemetryChannel') ?? UWT_DEFAULT_BROADCAST_CHANNEL
    }
  ]
};

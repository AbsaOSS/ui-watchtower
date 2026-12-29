import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal
} from '@angular/core';
import {
  UwtLogRecord,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';

/** One RUM event as the mock dataplane received it, with its batch's user. */
/** An entry the lab's own sink sent, and when it arrived. */
export interface LabCustomEntry {
  kind: string;
  eventType?: string;
  payload?: unknown;
  error?: unknown;
  receivedAt: string;
}

export interface LabRumEvent {
  /** RUM's own id for the event. */
  id: string;
  receivedAt: string;
  batch: number;
  user: { sessionId?: string; userId?: string };
  type: string;
  metadata: Record<string, unknown>;
  details: Record<string, unknown>;
}

export type LabBrokerMode =
  | 'ok'
  | 'null'
  | 'fail'
  | 'short-expiry'
  | 'flaky'
  | 'invalid'
  | 'null-on-refresh'
  | 'no-credentials-on-refresh';

/** RUM's own telemetries, as the mock broker names them. */
export const LAB_TELEMETRIES = [
  'errors',
  'performance',
  'interaction',
  'http',
  'replay'
] as const;

export type LabTelemetry = (typeof LAB_TELEMETRIES)[number];

/** RUM's telemetries as people read them: `default`, `none`, or a list. */
export function labTelemetriesLabel(
  telemetries: readonly string[] | null
): string {
  return telemetries === null ? 'default' : telemetries.join(', ') || 'none';
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function field(payload: unknown, key: string): string {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return value === undefined || value === null ? '' : String(value);
}

/**
 * Whether the mock backend has an event the app handed over, matched by
 * content: a BI or scenario event's payload is RUM's details, a log record
 * arrives as it was handed over, and an error, which RUM records its own
 * way, by its message.
 */
export function labArrivals(
  rum: readonly LabRumEvent[],
  custom: readonly LabCustomEntry[],
  logs: readonly UwtLogRecord[]
): (event: UwtTelemetryObservedEvent) => boolean {
  // A payload as RUM's details, or as the lab's own sink was given it.
  const details = new Set([
    ...rum.map((e) => JSON.stringify(e.details)),
    ...custom.map((e) => JSON.stringify(e.payload))
  ]);
  const errors = [
    ...rum
      .filter((e) => e.type.endsWith('js_error_event'))
      .map((e) => ({
        message: field(e.details, 'message'),
        at: e.receivedAt
      })),
    ...custom
      .filter((e) => e.kind === 'error')
      .map((e) => ({ message: field(e.error, 'message'), at: e.receivedAt }))
  ];
  const stored = new Set(logs.map((r) => JSON.stringify(r)));
  return (event) =>
    event.destination === 'log-provider'
      ? stored.has(JSON.stringify(event.payload))
      : event.kind === 'error'
        ? // Only its message is known, and an earlier error can share it:
          // one that arrived after this one was sent.
          errors.some(
            (e) =>
              e.message === field(event.payload, 'message') &&
              Date.parse(e.at) >= Date.parse(event.capturedAt)
          )
        : details.has(JSON.stringify(event.payload));
}

/** How often "On the wire" and the status bar ask the mock backend, in ms. */
const POLL_MS = 1500;

/**
 * `fetch` as it was before RUM wrapped it: this module loads before RUM
 * starts. RUM's `http` telemetry records the app's requests, and the lab's
 * own polling would otherwise add an event every 1.5 s, forever. The server
 * never polls.
 */
const labFetch =
  typeof window === 'undefined' ? fetch : window.fetch.bind(window);

/**
 * What actually reached the lab's mock backend: every RUM event the
 * dataplane received and every log record the log backend stored — the
 * other side of what the app (and the Event Inspector) says it sent.
 */
@Injectable({ providedIn: 'root' })
export class LabWire {
  /** Whether the mock backend has answered yet. */
  readonly polled = signal(false);
  readonly batches = signal(0);
  readonly rum = signal<readonly LabRumEvent[]>([]);
  readonly logs = signal<readonly UwtLogRecord[]>([]);
  /** What the lab's own sink received, with `?destination=custom`. */
  readonly custom = signal<readonly LabCustomEntry[]>([]);
  readonly brokerMode = signal<LabBrokerMode>('ok');

  // The next two change only when their content does: each poll brings new
  // objects, and a draft built from them would be reset under the user's
  // typing.

  /** Laid over the broker's app monitor config. */
  readonly brokerConfig = signal<Record<string, unknown>>(
    {},
    { equal: sameJson }
  );

  /** RUM telemetries the broker names; `null` for the library's default. */
  readonly telemetries = signal<readonly LabTelemetry[] | null>(null, {
    equal: sameJson
  });

  readonly telemetriesLabel = computed(() =>
    labTelemetriesLabel(this.telemetries())
  );

  /** The library's own events, as opposed to RUM's page views and timings. */
  readonly libraryEvents = computed(
    () => this.rum().filter((e) => e.type.startsWith('com.uwt.')).length
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    // In the browser only: on the server, a timer would keep the render from
    // ever finishing.
    afterNextRender(() => {
      const timer = setInterval(() => this.refresh(), POLL_MS);
      destroyRef.onDestroy(() => clearInterval(timer));
      this.refresh();
    });
  }

  async refresh(): Promise<void> {
    try {
      const [rum, logs, custom, state] = await Promise.all([
        labFetch('/__lab/rum').then((r) => r.json()),
        labFetch('/__lab/logs').then((r) => r.json()),
        labFetch('/__lab/custom').then((r) => r.json()),
        labFetch('/__lab/state').then((r) => r.json())
      ]);
      this.batches.set(rum.batches);
      this.rum.set(rum.events);
      this.logs.set(logs);
      this.custom.set(custom);
      this.brokerMode.set(state.brokerMode);
      this.brokerConfig.set(state.brokerConfig);
      this.telemetries.set(state.telemetries);
      this.polled.set(true);
    } catch {
      // The mock backend isn't running: `npm run lab` starts it.
    }
  }

  async reset(): Promise<void> {
    await labFetch('/__lab/reset', { method: 'POST' });
    await this.refresh();
  }

  /** The broker answers the next `/rum/init` this way; reload to apply it. */
  async setBrokerMode(mode: LabBrokerMode): Promise<void> {
    await labFetch('/__lab/broker-mode', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode })
    });
    this.brokerMode.set(mode);
  }

  /** Laid over the broker's next answer; reload to apply it. */
  async setBrokerConfig(config: Record<string, unknown>): Promise<void> {
    await labFetch('/__lab/broker-config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ config })
    });
    this.brokerConfig.set(config);
  }

  /** The broker names these in its next answer; reload to apply them. */
  async setTelemetries(
    telemetries: readonly LabTelemetry[] | null
  ): Promise<void> {
    await labFetch('/__lab/telemetries', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ telemetries })
    });
    this.telemetries.set(telemetries);
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  UwtTelemetryMonitor,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { LabOffComponent } from './lab-off.component';
import { LabSettingLinkComponent } from './lab-setting-link.component';
import { LabStoppedComponent } from './lab-stopped.component';
import { labArrivals, LabWire } from './lab-wire.service';

/** How many of the page's latest events are listed. */
const LISTED = 8;

const KIND: Record<UwtTelemetryObservedEvent['kind'], string> = {
  bi: 'BI',
  scenario: 'Scenario',
  'scenario-step': 'Step',
  log: 'Log',
  error: 'Error',
  unknown: 'Event'
};

function field(payload: unknown, key: string): string {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return value === undefined || value === null ? '' : String(value);
}

/** What an event is called, as the list shows it. */
function nameOf(event: UwtTelemetryObservedEvent): string {
  const p = event.payload;
  switch (event.kind) {
    case 'bi':
      return field(p, 'eventName');
    case 'scenario':
      return `${field(p, 'scenarioName')} · ${field(p, 'status')}`;
    case 'scenario-step':
      return `${field(p, 'scenarioName')} · ${field(p, 'name')}`;
    case 'log':
      return `${field(p, 'level')} · ${field(p, 'message')}`;
    case 'error':
      return `${field(p, 'name')}: ${field(p, 'message')}`;
    default:
      return 'eventType' in event ? event.eventType : '';
  }
}

/**
 * A page's results, beside its actions: the page's own readouts, projected,
 * then what the page has sent since it opened, each ticked once the lab's
 * mock backend has it ({@link labArrivals}). The latest change is said in a
 * polite live region.
 */
@Component({
  selector: 'lab-results',
  imports: [LabOffComponent, LabSettingLinkComponent, LabStoppedComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'lab-results' },
  template: `
    <h2>Results</h2>
    <ng-content />
    <h3>Sent from this page</h3>
    <lab-off />
    <lab-stopped />
    @if (items().length === 0) {
      <p>Nothing yet.</p>
    } @else {
      <ol class="lab-results__sent">
        @for (item of items(); track item.sequence) {
          <li>
            <span class="lab-results__kind">{{ item.kind }}</span>
            <span class="lab-results__name" [title]="item.name">{{
              item.name
            }}</span>
            <span
              class="lab-results__state"
              [class.lab-results__state--received]="item.received"
              >{{ item.received ? '✓ received' : 'sent' }}</span
            >
          </li>
        }
      </ol>
    }
    @if (console(); as flag) {
      <p>
        The browser's console can show each one too.
        <lab-setting-link [setting]="flag" label="Set up" />
      </p>
    }
    <p class="cps-sr-only" role="status">{{ said() }}</p>
  `
})
export class LabResultsComponent {
  /** The debug flag for what the page sends, by its id; none to leave it out. */
  readonly console = input<string>();

  private readonly wire = inject(LabWire);
  private readonly sent = signal<readonly UwtTelemetryObservedEvent[]>([]);

  /** Whether the mock backend has an event. */
  private readonly arrived = computed(() =>
    labArrivals(this.wire.rum(), this.wire.custom(), this.wire.logs())
  );

  protected readonly items = computed(() => {
    const arrived = this.arrived();
    return this.sent().map((event) => ({
      sequence: event.sequence,
      kind: KIND[event.kind],
      name: nameOf(event),
      received: arrived(event)
    }));
  });

  /** The latest event and where it is, for screen readers. */
  protected readonly said = computed(() => {
    const [latest] = this.items();
    return latest
      ? `${latest.kind} ${latest.name}: ${latest.received ? 'received' : 'sent'}.`
      : '';
  });

  constructor() {
    inject(UwtTelemetryMonitor)
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) =>
        this.sent.update((sent) => [event, ...sent].slice(0, LISTED))
      );
  }
}

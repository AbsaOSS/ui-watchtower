import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input
} from '@angular/core';
import { UwtTelemetryObservedEvent } from '@absaoss-cps/ngx-ui-watchtower';
import { LabActivity } from './lab-activity.service';
import { LabOffComponent } from './lab-off.component';
import { LAB_OPTIONS, LabFeature, labOff } from './lab-options';
import { LabRumCredentialsProvider } from './lab-rum-credentials.provider';
import { LabSettingLinkComponent } from './lab-setting-link.component';
import { LAB_USER_NAMES } from './lab-users';
import { labArrivals, LabWire } from './lab-wire.service';

/** How many cards are shown, newest first. */
const SHOWN = 10;

type Tone = 'success' | 'info' | 'warn' | 'error' | 'neutral';

/** An event as Explore shows it: in plain words, with the raw JSON a click away. */
interface LabCard {
  sequence: number;
  kind: string;
  name: string;
  outcome: string;
  tone: Tone;
  facts: string[];
  trail: string;
  received: boolean;
  json: string;
}

/** The Event Inspector's words for each kind. */
const KIND: Record<UwtTelemetryObservedEvent['kind'], string> = {
  bi: 'BI event',
  scenario: 'Scenario',
  'scenario-step': 'Step',
  log: 'Log',
  error: 'Error',
  unknown: 'Event'
};

const STATUS: Record<string, { outcome: string; tone: Tone }> = {
  success: { outcome: '✓ success', tone: 'success' },
  failure: { outcome: '✗ failure', tone: 'error' },
  abandoned: { outcome: 'abandoned', tone: 'warn' },
  timeout: { outcome: 'timed out', tone: 'warn' },
  incomplete: { outcome: 'incomplete', tone: 'warn' }
};

const LEVEL_TONE: Record<string, Tone> = {
  log: 'info',
  warn: 'warn',
  error: 'error'
};

type Fields = Record<string, unknown>;

function text(value: unknown): string {
  const shown =
    value === undefined || value === null
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  return shown.length > 60 ? `${shown.slice(0, 59)}…` : shown;
}

function seconds(ms: unknown): string {
  return typeof ms === 'number' ? `${(ms / 1000).toFixed(1)} s` : '';
}

/** `key: value` for each of a payload's metadata, as far as it is shown. */
function metadataFacts(metadata: unknown): string[] {
  return Object.entries((metadata as Fields | undefined) ?? {})
    .slice(0, 5)
    .map(([key, value]) => `${key}: ${text(value)}`);
}

function card(
  event: UwtTelemetryObservedEvent
): Omit<LabCard, 'sequence' | 'trail' | 'received' | 'json'> {
  // A forwarded payload is plain JSON: read every field as possibly absent.
  const p = event.payload as Fields;
  const facts: string[] = [];
  let name = '';
  let outcome = '';
  let tone: Tone = 'neutral';
  switch (event.kind) {
    case 'scenario': {
      name = text(p.scenarioName);
      ({ outcome, tone } = STATUS[text(p.status)] ?? {
        outcome: text(p.status),
        tone: 'neutral'
      });
      facts.push(seconds(p.delta));
      const steps = ((p.steps as Fields[] | undefined) ?? [])
        .filter((s) => s.name !== 'scenario-start' && s.name !== 'scenario-end')
        .map((s) => `${text(s.name)} ${seconds(s.stepDelta)}`.trim());
      if (steps.length > 0) {
        facts.push(`steps: ${steps.join(', ')}`);
      }
      facts.push(text((p.error as Fields | undefined)?.message));
      facts.push(...metadataFacts(p.metadata));
      break;
    }
    case 'bi':
      name = text(p.eventName);
      facts.push(...metadataFacts(p.metadata));
      break;
    case 'log':
      name = text(p.message);
      outcome = text(p.level);
      tone = LEVEL_TONE[outcome] ?? 'neutral';
      facts.push(p.logger ? `logger: ${text(p.logger)}` : '');
      facts.push(text((p.error as Fields | undefined)?.message));
      facts.push(...metadataFacts(p.metadata));
      break;
    case 'error':
      name = `${text(p.name)}: ${text(p.message)}`;
      outcome = 'error';
      tone = 'error';
      facts.push("RUM's copy of an error log");
      break;
    default:
      name = text(p.name ?? p.eventName ?? event.kind);
  }
  const user = text(p.userId);
  if (user) {
    facts.push(`user: ${LAB_USER_NAMES[user] ?? user}`);
  }
  if (event.origin.forwarded) {
    facts.push(`↪ from ${event.origin.application ?? 'an embedded app'}`);
  }
  return {
    kind: KIND[event.kind],
    name,
    outcome,
    tone,
    facts: facts.filter(Boolean)
  };
}

/**
 * Explore's readout: what the app handed over, as readable cards, each
 * following its event to where it is received. `match` picks a topic's
 * events from everything sent since the page loaded.
 */
@Component({
  selector: 'lab-sent',
  imports: [LabOffComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'lab-sent' },
  template: `
    <h2>What was sent</h2>
    <p>Newest first. Open one to see the raw JSON.</p>
    <lab-off [of]="features()" />
    @if (stopped(); as why) {
      <p>
        {{ why.text }}
        <lab-setting-link [setting]="why.setting" />
      </p>
    }
    @if (cards().length === 0) {
      @if (!allOff()) {
        <p class="lab-sent__empty">{{ empty() }}</p>
      }
    } @else {
      <ol class="lab-sent__list">
        @for (card of cards(); track card.sequence) {
          <li class="lab-sent__card">
            <p class="lab-sent__title">
              <span class="lab-sent__kind">{{ card.kind }}</span>
              <strong class="lab-sent__name">{{ card.name }}</strong>
              @if (card.outcome) {
                <span
                  [class]="'lab-sent__outcome lab-sent__outcome--' + card.tone"
                  >{{ card.outcome }}</span
                >
              }
            </p>
            @if (card.facts.length > 0) {
              <ul class="lab-sent__facts">
                @for (fact of card.facts; track $index) {
                  <li>{{ fact }}</li>
                }
              </ul>
            }
            <p
              class="lab-sent__trail"
              [class.lab-sent__trail--received]="card.received">
              {{ card.trail }}
            </p>
            <details>
              <summary>Raw JSON</summary>
              <pre class="lab-readout" tabindex="0">{{ card.json }}</pre>
            </details>
          </li>
        }
      </ol>
    }
    <p class="cps-sr-only" role="status">{{ said() }}</p>
  `
})
export class LabSentComponent {
  /** Which events this readout shows. */
  readonly match =
    input.required<(event: UwtTelemetryObservedEvent) => boolean>();

  /** The features that send them, to say when one is off. */
  readonly features = input.required<LabFeature[]>();

  /** Shown while none has been sent. */
  readonly empty = input('Nothing yet: try one of the buttons.');

  private readonly activity = inject(LabActivity);
  private readonly wire = inject(LabWire);
  private readonly options = inject(LAB_OPTIONS);
  private readonly destination = this.options.destination;
  private readonly startup = inject(LabRumCredentialsProvider).startup;

  /** Nothing these examples do sends anything in this run. */
  protected readonly allOff = computed(
    () =>
      !this.options.telemetry ||
      labOff(this.options, this.features()).length === this.features().length
  );

  /**
   * Why nothing handed over goes further in this run, and the setting for it.
   * Logs don't go this way: they have a backend of their own.
   */
  protected readonly stopped = computed(() => {
    if (this.features().every((feature) => feature === 'logging')) {
      return null;
    }
    if (this.destination === 'noop') {
      return {
        text: 'The destination is noop, which sends nothing.',
        setting: 'start.destination'
      };
    }
    // How the mock broker answered this page load.
    const mode = this.startup()?.mode;
    return mode === 'null' || mode === 'invalid'
      ? { text: 'RUM is off for this page load.', setting: 'rum.mode' }
      : mode === 'fail'
        ? { text: "RUM hasn't started: its broker fails.", setting: 'rum.mode' }
        : null;
  });

  private readonly arrived = computed(() =>
    labArrivals(this.wire.rum(), this.wire.custom(), this.wire.logs())
  );

  protected readonly cards = computed<LabCard[]>(() => {
    const arrived = this.arrived();
    const match = this.match();
    return this.activity
      .events()
      .filter(match)
      .slice(0, SHOWN)
      .map((event) => {
        const received = arrived(event);
        return {
          ...card(event),
          sequence: event.sequence,
          received,
          trail: this.trail(event, received),
          json: JSON.stringify(event.payload, null, 2)
        };
      });
  });

  /** The latest card and where its event is, for screen readers. */
  protected readonly said = computed(() => {
    const [latest] = this.cards();
    return latest ? `${latest.kind} ${latest.name}: ${latest.trail}` : '';
  });

  private trail(event: UwtTelemetryObservedEvent, received: boolean): string {
    if (event.destination === 'log-provider') {
      return received
        ? '✓ Received by the log backend'
        : 'Handed to the log backend, waiting to be sent';
    }
    if (this.destination === 'noop') {
      return 'Handed to the noop destination, which sends nothing';
    }
    if (this.destination === 'custom') {
      return received
        ? "✓ Received by the lab's own sink"
        : "Handed to the lab's own sink, waiting to be sent";
    }
    if (received) {
      return '✓ Received by RUM';
    }
    // How the mock broker answered this page load.
    const mode = this.startup()?.mode;
    return mode === 'null' || mode === 'invalid'
      ? 'Handed to RUM, which is off for this page: not sent'
      : mode === 'fail'
        ? "Handed to RUM, which hasn't started"
        : 'Handed to RUM, waiting to be sent';
  }
}

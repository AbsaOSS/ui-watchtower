import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  UwtScenarioRecord,
  UwtScenarioStatus,
  UwtScenarioStep
} from '@absaoss-cps/ngx-ui-watchtower';
import {
  CpsButtonComponent,
  CpsInputComponent,
  CpsProgressCircularComponent
} from 'cps-ui-kit';
import { LabLiveScenario, labStepKey } from './lab-live-scenario.service';

/** `m:ss`, as a clock shows it. */
export function labClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Each point's drawing, on a 24 by 24 grid: the kit has no play or clock. */
const ICON = {
  start: 'M9.5 7.5v9l7-4.5z',
  success: 'M5 12.5l4.5 4.5L19 7.5',
  failure: 'M7 7l10 10M17 7L7 17',
  timeout: 'M12 6v6l4 2.5',
  abandoned: 'M6 18L18 6',
  incomplete: 'M6 12h12',
  endless: 'M7 12h.01M12 12h.01M17 12h.01'
};

function ending(
  record: UwtScenarioRecord,
  timeoutMs: number
): { title: string; note: string } {
  const after = `after ${seconds(record.delta)}`;
  switch (record.status) {
    case 'success':
      return { title: `Completed ${after}`, note: '' };
    case 'failure':
      return { title: `Failed ${after}`, note: '' };
    case 'incomplete':
      return {
        title: `Incomplete ${after}`,
        note: 'It ended without reaching its goal, and without breaking.'
      };
    case 'timeout':
      return {
        title: `Timed out ${after}`,
        note: `Nobody ended it within ${timeoutMs / 1000} s, so the library did.`
      };
    default:
      return record.metadata?.abandonedBy === 'page-hidden'
        ? {
            title: `Abandoned ${after}`,
            note: 'The page went away while it ran, so the library ended it.'
          }
        : {
            title: `Cancelled ${after}`,
            note: 'It is recorded as abandoned.'
          };
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** A step's data, and the reason, message or error it ended with. */
function notes(step: UwtScenarioStep): string[] {
  return [
    [step.reason, step.message ?? step.error?.message]
      .filter(Boolean)
      .join(': '),
    ...Object.entries(step.metadata ?? {}).map(
      ([key, value]) => `${key}=${value}`
    )
  ].filter(Boolean);
}

/**
 * The running scenario over time, top to bottom: its start, a card for each
 * step, and its time limit. The line fills from the last step towards the
 * limit, and is there when time is up. Beside that stretch goes what is
 * projected: what to add next.
 */
@Component({
  selector: 'lab-live-timeline',
  imports: [
    CpsButtonComponent,
    CpsInputComponent,
    CpsProgressCircularComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="lab-timeline" [class.lab-timeline--low]="live.low()">
      <li class="lab-timeline__row">
        <span class="lab-timeline__time">0:00</span>
        <span class="lab-timeline__dot">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icon.start" fill="currentColor" />
          </svg>
        </span>
        <strong class="lab-timeline__body">Started</strong>
      </li>
      @for (step of steps(); track $index) {
        <li class="lab-timeline__row">
          <span class="lab-timeline__time">{{ step.at }}</span>
          <span [class]="'lab-timeline__dot lab-timeline__dot--' + step.state">
            @if (step.icon) {
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path [attr.d]="step.icon" />
              </svg>
            } @else {
              <cps-progress-circular
                aria-hidden="true"
                color="calm"
                diameter="1.125rem"
                strokeWidth="0.1875rem" />
            }
          </span>
          <div class="lab-timeline__body lab-timeline__card">
            <p class="lab-timeline__title">
              <strong>{{ step.name }}</strong>
              <span [class]="'lab-live__word lab-live__word--' + step.state">{{
                step.state
              }}</span>
              <span class="lab-timeline__took">{{ step.took }}</span>
              @if (step.delivery) {
                <span class="lab-timeline__delivery">{{ step.delivery }}</span>
              }
            </p>
            @if (step.notes.length > 0) {
              <ul class="lab-live__facts">
                @for (note of step.notes; track $index) {
                  <li>{{ note }}</li>
                }
              </ul>
            }
            @if (step.state === 'open') {
              @if (live.requesting()) {
                <p>{{ live.requesting() }} in progress</p>
              } @else {
                <p>Open until you end it or add the next step.</p>
                <div class="lab-live__fields">
                  <cps-input
                    label="Reason, optional"
                    width="9rem"
                    [hideDetails]="true"
                    [value]="reason()"
                    (valueChanged)="reason.set($event)" />
                  <cps-input
                    label="Message, optional"
                    width="10rem"
                    [hideDetails]="true"
                    [value]="message()"
                    (valueChanged)="message.set($event)" />
                  <cps-button
                    label="End step"
                    type="outlined"
                    (clicked)="close('endStep')" />
                  <cps-button
                    label="Fail step"
                    type="outlined"
                    (clicked)="close('failStep')" />
                </div>
              }
            }
          </div>
        </li>
      }
      @if (live.phase() === 'running') {
        <li
          class="lab-timeline__row lab-timeline__row--now"
          [style.--at]="filled()">
          <span class="lab-timeline__time">
            @if (limit()) {
              <span class="lab-timeline__now">{{ sofar() }}</span>
            }
          </span>
          <span class="lab-timeline__track">
            <span
              class="lab-timeline__fill"
              [class.lab-timeline__fill--endless]="!limit()"></span>
          </span>
          <div class="lab-timeline__body"><ng-content /></div>
        </li>
        <li class="lab-timeline__row">
          <span class="lab-timeline__time">{{ limitAt() }}</span>
          <span class="lab-timeline__dot lab-timeline__dot--ahead">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path [attr.d]="limit() ? icon.timeout : icon.endless" />
            </svg>
          </span>
          <div class="lab-timeline__body">
            @if (limit()) {
              <strong class="lab-timeline__limit"
                >Times out in {{ live.left() }} s</strong
              >
              <p>If it hasn't ended by then, the library ends it.</p>
            } @else {
              <strong>No time limit</strong>
              <p>It runs until you end it, or the page goes away.</p>
            }
          </div>
        </li>
      } @else if (end(); as end) {
        <li class="lab-timeline__row">
          <span class="lab-timeline__time">{{ end.at }}</span>
          <span [class]="'lab-timeline__dot lab-timeline__dot--' + end.status">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path [attr.d]="end.icon" />
            </svg>
          </span>
          <div class="lab-timeline__body">
            <strong [class]="'lab-live__word lab-live__word--' + end.status">{{
              end.title
            }}</strong>
            <p>{{ end.note }} One event was sent with the whole scenario.</p>
            @if (end.facts.length > 0) {
              <ul class="lab-live__facts">
                @for (fact of end.facts; track $index) {
                  <li>{{ fact }}</li>
                }
              </ul>
            }
          </div>
        </li>
      }
    </ol>
  `
})
export class LabLiveTimelineComponent {
  protected readonly live = inject(LabLiveScenario);
  protected readonly icon = ICON;

  protected readonly reason = signal('');
  protected readonly message = signal('');

  /** The declared ones, without the library's own markers at each end. */
  private readonly own = computed(() =>
    (this.live.record()?.steps ?? []).filter(
      ({ name }) => name !== 'scenario-start' && name !== 'scenario-end'
    )
  );

  protected readonly steps = computed(() =>
    this.own().map((step) => {
      const state = step.status ?? 'open';
      return {
        name: step.name,
        state,
        icon: step.status && ICON[step.status],
        at: labClock(step.startOffset / 1000),
        took: seconds(step.stepDelta ?? this.live.elapsed() - step.startOffset),
        delivery:
          state === 'open'
            ? ''
            : this.live.sentSteps().includes(labStepKey(step))
              ? 'Event sent'
              : 'Goes with the final event',
        notes: notes(step)
      };
    })
  );

  /** The time limit in ms, 0 for none. */
  protected readonly limit = computed(
    () => this.live.options()?.timeoutMs ?? 0
  );

  protected readonly limitAt = computed(() =>
    this.limit() ? labClock(this.limit() / 1000) : ''
  );

  protected readonly sofar = computed(() =>
    labClock(this.live.elapsed() / 1000)
  );

  /** How much of the way from the last step to the limit is behind, in %. */
  protected readonly filled = computed(() => {
    const from = this.own().at(-1)?.startOffset ?? 0;
    const way = this.limit() - from;
    return way > 0
      ? Math.min(100, ((this.live.elapsed() - from) / way) * 100)
      : 0;
  });

  protected readonly end = computed(() => {
    const record = this.live.record();
    if (!record?.status) {
      return undefined;
    }
    const status: UwtScenarioStatus = record.status;
    return {
      status,
      icon: ICON[status],
      at: labClock(record.delta / 1000),
      ...ending(record, this.limit()),
      facts:
        status === 'timeout'
          ? []
          : [
              record.statusCode === undefined
                ? ''
                : `status code ${record.statusCode}`,
              record.reason ? `reason ${record.reason}` : '',
              record.message ?? ''
            ].filter(Boolean)
    };
  });

  protected close(how: 'endStep' | 'failStep'): void {
    this.live[how]({
      ...(this.reason().trim() && { reason: this.reason().trim() }),
      ...(this.message().trim() && { message: this.message().trim() })
    });
    this.reason.set('');
    this.message.set('');
  }
}

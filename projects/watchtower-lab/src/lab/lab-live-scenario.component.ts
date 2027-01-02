import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked
} from '@angular/core';
import {
  UwtScenarioTelemetryService,
  UwtTelemetryMetadata
} from '@absaoss-cps/ngx-ui-watchtower';
import {
  CpsButtonComponent,
  CpsButtonToggleComponent,
  CpsButtonToggleOption,
  CpsCheckboxComponent,
  CpsInputComponent,
  CpsSelectComponent,
  CpsSwitchComponent
} from 'cps-ui-kit';
import {
  LabEnding,
  LabLiveScenario,
  LabStepWork
} from './lab-live-scenario.service';
import {
  labClock,
  LabLiveTimelineComponent
} from './lab-live-timeline.component';
import { fromQuery, LAB_DEFAULTS, labOff } from './lab-options';
import { LabRun } from './lab-run.service';
import { LabSettingLinkComponent } from './lab-setting-link.component';
import { LabSettings } from './lab-settings.service';
import { LabWorkspace } from './lab-workspace.service';

/** What each kind of step does, and the name it suggests. */
const WORK: { value: LabStepWork; label: string; name: string }[] = [
  { value: 'insert', label: 'Insert a record', name: 'insert-record' },
  { value: 'read', label: 'Read the records', name: 'read-records' },
  {
    value: 'insert-fails',
    label: 'Insert a record, and fail',
    name: 'insert-record'
  },
  { value: 'none', label: 'Nothing: I end it myself', name: 'confirm' }
];

const NO_PARENT = { value: '', label: 'No other scenario' };

/** `plan=pro, items=3` as metadata: a number or boolean reads as one. */
function pairs(text: string): UwtTelemetryMetadata | undefined {
  const entries = text
    .split(',')
    .map((pair) => pair.split('='))
    .filter(([key]) => key.trim())
    .map(([key, ...value]) => [
      key.trim(),
      fromQuery(value.join('=').trim() || 'true')
    ]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** `text` under `key`, unless it is empty. */
const given = (key: string, text: string) =>
  text.trim() ? { [key]: text.trim() } : {};

/**
 * A scenario run step by step: a short form to start it, then its state, its
 * timeline with what to add next, and the ways to end it.
 */
@Component({
  selector: 'lab-live-scenario',
  imports: [
    CpsButtonComponent,
    CpsButtonToggleComponent,
    CpsCheckboxComponent,
    CpsInputComponent,
    CpsSelectComponent,
    CpsSwitchComponent,
    LabLiveTimelineComponent,
    LabSettingLinkComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-live" aria-labelledby="lab-live-title">
      @if (live.phase() === 'ready') {
        <div class="lab-live__part">
          <div>
            <h2 id="lab-live-title" tabindex="-1">Run one step by step</h2>
            <p>Start it, add steps while it runs, then say how it ended.</p>
          </div>
          <form class="lab-live__form" (submit)="start($event)">
            <div class="lab-live__fields">
              <cps-input
                label="Name"
                width="13rem"
                [hideDetails]="true"
                [value]="name()"
                (valueChanged)="name.set($event)" />
              <cps-input
                type="number"
                label="Time limit, seconds"
                width="10rem"
                [hideDetails]="true"
                [disabled]="noLimit()"
                [value]="limit()"
                (valueChanged)="typedLimit.set($event)" />
              <cps-checkbox
                label="No limit"
                [value]="noLimit()"
                (valueChanged)="saidNoLimit.set($event)" />
              <cps-button
                label="Start scenario"
                nativeType="submit"
                [disabled]="!!off() || !!problem()" />
            </div>
            @if (off(); as off) {
              <p>
                {{
                  off.name === 'telemetry' ? 'Telemetry is' : 'Scenarios are'
                }}
                off in this run, so there would be nothing to show.
                <lab-setting-link
                  [setting]="off.setting"
                  [label]="'Turn on ' + off.name" />
              </p>
            } @else if (problem()) {
              <p class="lab-live__problem" role="alert">{{ problem() }}</p>
            }
            <div class="lab-live__options">
              <cps-button
                type="borderless"
                [label]="more() ? 'Fewer options' : 'More options'"
                [ariaExpanded]="more()"
                (clicked)="more.set(!more())" />
              <cps-switch
                label="Send an event as each step closes"
                [value]="stepEvents()"
                (valueChanged)="settings.set(stepEventsSetting, $event)" />
              <lab-setting-link
                [setting]="stepEventsSetting"
                label="See it in Settings" />
            </div>
            @if (more()) {
              <div class="lab-live__fields lab-live__more">
                <cps-input
                  label="Feature"
                  width="13rem"
                  [hideDetails]="true"
                  [value]="feature()"
                  (valueChanged)="feature.set($event)" />
                <cps-input
                  label="Operation"
                  width="13rem"
                  [hideDetails]="true"
                  [value]="operation()"
                  (valueChanged)="operation.set($event)" />
                <cps-input
                  label="Route"
                  width="13rem"
                  [hideDetails]="true"
                  placeholder="/orders/:id"
                  [value]="route()"
                  (valueChanged)="route.set($event)" />
                <cps-input
                  label="Data"
                  width="13rem"
                  [hideDetails]="true"
                  placeholder="plan=pro, items=3"
                  [value]="data()"
                  (valueChanged)="data.set($event)" />
                <cps-input
                  type="number"
                  label="Began earlier, seconds"
                  width="13rem"
                  [hideDetails]="true"
                  infoTooltip="Counts from before Start, as when a click came first. Since this page loaded at most: the library ignores more."
                  [value]="earlier()"
                  (valueChanged)="earlier.set($event)" />
                <cps-select
                  label="Part of"
                  width="13rem"
                  [hideDetails]="true"
                  [returnObject]="false"
                  [options]="parents()"
                  [value]="parent()"
                  (valueChanged)="parent.set($event)" />
              </div>
            }
          </form>
        </div>
      } @else {
        <div class="lab-live__part lab-live__bar">
          <div class="lab-live__about">
            <h2 id="lab-live-title" tabindex="-1">
              {{ live.record()?.scenarioName }}
              <span [class]="'lab-live__word lab-live__word--' + state()">{{
                state()
              }}</span>
            </h2>
            <p>{{ counts() }}</p>
          </div>
          @if (live.phase() === 'running') {
            <p
              class="lab-live__clock"
              [class.lab-live__clock--low]="live.low()">
              <strong>{{ clock() }}</strong>
              {{ live.options()?.timeoutMs ? 'left' : 'so far' }}
            </p>
            <div class="lab-actions" role="group" aria-label="End the scenario">
              <cps-button label="Complete" (clicked)="end('complete')" />
              <cps-button
                label="Fail"
                type="outlined"
                (clicked)="end('fail')" />
              <cps-button
                label="Incomplete"
                type="outlined"
                (clicked)="end('incomplete')" />
              <cps-button
                label="Cancel"
                type="outlined"
                (clicked)="end('cancel')" />
            </div>
          } @else {
            <div class="lab-actions">
              <cps-button
                class="lab-live__again"
                label="Run again"
                (clicked)="again()" />
              <cps-button
                label="New scenario"
                type="outlined"
                (clicked)="live.clear()" />
            </div>
          }
        </div>
        @if (live.phase() === 'running') {
          <div class="lab-live__part">
            <div class="lab-live__options">
              <cps-button
                type="borderless"
                [label]="
                  details()
                    ? 'End it without details'
                    : 'Add details to how it ends'
                "
                [ariaExpanded]="details()"
                (clicked)="details.set(!details())" />
            </div>
            @if (details()) {
              <div class="lab-live__fields">
                <cps-input
                  label="Status code"
                  width="8rem"
                  [hideDetails]="true"
                  [value]="statusCode()"
                  (valueChanged)="statusCode.set($event)" />
                <cps-input
                  label="Reason"
                  width="13rem"
                  [hideDetails]="true"
                  [value]="reason()"
                  (valueChanged)="reason.set($event)" />
                <cps-input
                  label="Message"
                  width="18rem"
                  [hideDetails]="true"
                  [value]="message()"
                  (valueChanged)="message.set($event)" />
              </div>
            }
          </div>
        }
        @if (work().length > 0 || facts().length > 0) {
          <dl class="lab-live__part lab-live__whole">
            @if (work().length > 0) {
              <div>
                <dt>Repeated work</dt>
                <dd>
                  <ul class="lab-live__facts">
                    @for (item of work(); track item) {
                      <li>{{ item }}</li>
                    }
                  </ul>
                </dd>
              </div>
            }
            @if (facts().length > 0) {
              <div>
                <dt>Data</dt>
                <dd>
                  <ul class="lab-live__facts">
                    @for (item of facts(); track item) {
                      <li>{{ item }}</li>
                    }
                  </ul>
                </dd>
              </div>
            }
          </dl>
        }
        @if (live.record()?.exceededStepsLimit) {
          <p class="lab-live__part">
            This scenario keeps {{ live.maxSteps() }}
            {{ live.maxSteps() === 1 ? 'step' : 'steps' }} (maxSteps): later
            ones are counted, but aren't kept or shown below.
            <lab-setting-link setting="scenarios.maxSteps" />
          </p>
        }
        <lab-live-timeline>
          <div class="lab-live__next">
            <cps-button-toggle
              ariaLabel="What to add"
              [options]="kinds"
              [equalWidths]="false"
              [value]="kind()"
              (valueChanged)="kind.set($event)" />
            @switch (kind()) {
              @case ('step') {
                <form class="lab-live__fields" (submit)="addStep($event)">
                  <cps-select
                    label="What it does"
                    width="13rem"
                    [hideDetails]="true"
                    [returnObject]="false"
                    [options]="works"
                    [value]="stepWork()"
                    (valueChanged)="stepWork.set($event)" />
                  <cps-input
                    label="Step name"
                    width="9.5rem"
                    [hideDetails]="true"
                    [value]="stepName()"
                    (valueChanged)="stepName.set($event)" />
                  <cps-input
                    label="Data"
                    width="9.5rem"
                    [hideDetails]="true"
                    placeholder="rows=3"
                    [value]="stepData()"
                    (valueChanged)="stepData.set($event)" />
                  <!-- Loading, not disabled, so it keeps the focus. -->
                  <cps-button
                    label="Add step"
                    nativeType="submit"
                    [loading]="!!live.requesting()" />
                </form>
                <p>{{ stepHint() }}</p>
              }
              @case ('work') {
                <form class="lab-live__fields" (submit)="repeat($event)">
                  <cps-input
                    label="Name"
                    width="11rem"
                    [hideDetails]="true"
                    [value]="workName()"
                    (valueChanged)="workName.set($event)" />
                  <cps-input
                    type="number"
                    label="Calls"
                    width="6rem"
                    [hideDetails]="true"
                    [value]="calls()"
                    (valueChanged)="calls.set($event)" />
                  <cps-input
                    type="number"
                    label="Each takes, ms"
                    width="8rem"
                    [hideDetails]="true"
                    [value]="callMs()"
                    (valueChanged)="callMs.set($event)" />
                  <cps-button
                    label="Run the calls"
                    nativeType="submit"
                    [loading]="!!live.repeating()" />
                </form>
                <p>
                  Many short calls, counted and summed under one name. They have
                  no place on the line, so they show above it.
                </p>
              }
              @case ('data') {
                <form class="lab-live__fields" (submit)="addData($event)">
                  <cps-input
                    label="Data"
                    width="16rem"
                    [hideDetails]="true"
                    [value]="moreData()"
                    (valueChanged)="moreData.set($event)" />
                  <cps-button label="Add data" nativeType="submit" />
                </form>
                <p>Goes on the whole scenario, not on one step.</p>
              }
            }
          </div>
        </lab-live-timeline>
      }
      <p class="cps-sr-only" role="status">{{ said() }}</p>
    </section>
  `
})
export class LabLiveScenarioComponent {
  protected readonly live = inject(LabLiveScenario);
  private readonly scenarios = inject(UwtScenarioTelemetryService);
  private readonly run = inject(LabRun);
  protected readonly settings = inject(LabSettings);
  private readonly workspace = inject(LabWorkspace);
  private readonly document = inject(DOCUMENT);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  /** Off, a scenario records nothing and never ends. */
  protected readonly off = computed(() =>
    labOff(this.run.options(), ['scenarios']).at(0)
  );

  // The start form.
  protected readonly name = this.workspace.signal('live.name', 'checkout');
  /** The time limit as typed or, until then, the one in Settings. */
  protected readonly typedLimit = this.workspace.signal<string | null>(
    'live.limit',
    null
  );

  protected readonly saidNoLimit = this.workspace.signal<boolean | null>(
    'live.no-limit',
    null
  );

  private readonly defaultMs = computed(
    () => this.run.config().scenarios.defaultTimeoutMs
  );

  protected readonly limit = computed(
    () =>
      this.typedLimit() ??
      String(
        (this.defaultMs() || LAB_DEFAULTS.scenarios.defaultTimeoutMs) / 1000
      )
  );

  protected readonly noLimit = computed(
    () => this.saidNoLimit() ?? this.defaultMs() === 0
  );

  protected readonly more = this.workspace.signal('live.more', false);
  protected readonly feature = this.workspace.signal('live.feature', '');
  protected readonly operation = this.workspace.signal('live.operation', '');
  protected readonly route = this.workspace.signal('live.route', '');
  protected readonly data = this.workspace.signal('live.data', '');
  protected readonly earlier = this.workspace.signal('live.earlier', '');
  /** Not kept: the one chosen may have ended by the next visit. */
  protected readonly parent = signal('');
  /** Read anew as the options open, and as each run ends. */
  protected readonly parents = computed(() => {
    const last = this.live.lastId();
    return this.more() && this.live.phase() === 'ready'
      ? [
          NO_PARENT,
          ...this.scenarios
            .getActive()
            .map(({ id, name }) => ({ value: id, label: `${name}, running` })),
          ...(last ? [{ value: last, label: 'The one run before' }] : [])
        ]
      : [NO_PARENT];
  });

  protected readonly problem = computed(() =>
    !this.name().trim()
      ? 'It needs a name.'
      : !this.noLimit() && !(Number(this.limit()) > 0)
        ? 'The time limit is more than 0 seconds, or No limit.'
        : ''
  );

  protected readonly stepEventsSetting = 'scenarios.emitLifecycleEvents';
  protected readonly stepEvents = computed(
    () => this.settings.value(this.stepEventsSetting) === true
  );

  // How it ends.
  protected readonly details = this.workspace.signal('live.details', false);
  protected readonly statusCode = this.workspace.signal('live.status-code', '');
  protected readonly reason = this.workspace.signal('live.reason', '');
  protected readonly message = this.workspace.signal('live.message', '');

  // What to add next.
  protected readonly kinds: CpsButtonToggleOption[] = [
    { value: 'step', label: 'Step' },
    { value: 'work', label: 'Repeated work' },
    { value: 'data', label: 'Data' }
  ];

  protected readonly kind = signal<'step' | 'work' | 'data'>('step');
  protected readonly works = WORK;
  protected readonly stepWork = signal<LabStepWork>('insert');
  /** The kind of step suggests one. */
  protected readonly stepName = linkedSignal(
    () => WORK.find(({ value }) => value === this.stepWork())!.name
  );

  protected readonly stepData = signal('');
  protected readonly workName = signal('format-row');
  protected readonly calls = signal('20');
  protected readonly callMs = signal('40');
  protected readonly moreData = signal('plan=pro');

  protected readonly state = computed(
    () => this.live.record()?.status ?? 'running'
  );

  protected readonly clock = computed(() =>
    labClock(
      this.live.options()?.timeoutMs
        ? this.live.left()
        : this.live.elapsed() / 1000
    )
  );

  protected readonly counts = computed(() => {
    const steps = this.live.record()?.stepCount ?? 0;
    const sent = this.live.sent();
    return `${steps} step${steps === 1 ? '' : 's'}, ${sent} event${sent === 1 ? '' : 's'} sent`;
  });

  protected readonly work = computed(() =>
    (this.live.record()?.aggregates ?? []).map(
      ({ name, callCount, elapsed }) =>
        `${name}: ${callCount} call${callCount === 1 ? '' : 's'}, ${(elapsed / 1000).toFixed(1)} s`
    )
  );

  protected readonly facts = computed(() =>
    Object.entries(this.live.record()?.metadata ?? {}).map(
      ([key, value]) => `${key}=${value}`
    )
  );

  /** The step open now, which the next one ends. */
  private readonly open = computed(() => {
    const last = this.live.record()?.steps.at(-1);
    return last && !last.status ? last.name : undefined;
  });

  protected readonly stepHint = computed(() => {
    const open = this.open();
    return this.live.requesting()
      ? `Waiting for ${open ?? 'the request'} to finish.`
      : open
        ? `Adding a step ends ${open}.`
        : 'The step appears on the line, at this moment.';
  });

  /** Its latest change, for screen readers: never the time, which moves. */
  protected readonly said = computed(() => {
    const record = this.live.record();
    if (!record) {
      return '';
    }
    if (record.status) {
      return `${record.scenarioName} ended: ${record.status}.`;
    }
    const last = record.steps.at(-1);
    return record.stepCount > 0 && last
      ? `Step ${record.stepCount}, ${last.name}: ${last.status ?? 'open'}.`
      : `${record.scenarioName} is running.`;
  });

  constructor() {
    // Each phase takes the last one's controls away. When the focus was in
    // them, it moves on: to Run again, or to the title. A timeout comes by
    // itself, maybe mid-keystroke, so it never puts it on a button.
    let before = untracked(this.live.phase);
    effect(() => {
      const phase = this.live.phase();
      if (phase === before) {
        return;
      }
      before = phase;
      const byHand = untracked(this.state) !== 'timeout';
      const focused = this.document.activeElement;
      // Safari doesn't focus a button it clicks: the focus is then nowhere.
      const clicked = byHand && focused === this.document.body;
      if (!clicked && !this.host.nativeElement.contains(focused)) {
        return;
      }
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLElement>(
              phase === 'ended' && byHand
                ? '.lab-live__again button'
                : '#lab-live-title'
            )
            ?.focus(),
        { injector: this.injector }
      );
    });
  }

  protected start(event: Event): void {
    event.preventDefault();
    if (this.off() || this.problem()) {
      return;
    }
    this.live.start({
      name: this.name().trim(),
      timeoutMs: this.noLimit() ? 0 : Number(this.limit()) * 1000,
      ...given('feature', this.feature()),
      ...given('operation', this.operation()),
      ...given('route', this.route()),
      metadata: pairs(this.data()),
      beganEarlierMs: Number(this.earlier()) * 1000 || 0,
      parentScenarioId: this.parent() || undefined
    });
  }

  protected again(): void {
    this.live.start(this.live.options()!);
  }

  protected addStep(event: Event): void {
    event.preventDefault();
    this.live.addStep(
      this.stepName().trim() || 'step',
      this.stepWork(),
      pairs(this.stepData())
    );
    this.stepData.set('');
  }

  protected async repeat(event: Event): Promise<void> {
    event.preventDefault();
    await this.live.repeat(
      this.workName().trim() || 'format-row',
      Math.max(1, Number(this.calls()) || 1),
      Math.max(1, Number(this.callMs()) || 1)
    );
  }

  protected addData(event: Event): void {
    event.preventDefault();
    const metadata = pairs(this.moreData());
    if (metadata) {
      this.live.setData(metadata);
    }
  }

  protected end(how: LabEnding): void {
    const code = this.statusCode().trim();
    this.live.end(
      how,
      this.details()
        ? {
            // An HTTP status is a number, a business code may not be.
            ...(code && { statusCode: Number(code) || code }),
            ...given('reason', this.reason()),
            ...given('message', this.message())
          }
        : {}
    );
  }
}

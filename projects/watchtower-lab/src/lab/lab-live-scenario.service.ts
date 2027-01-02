import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map, Observable, Subscription } from 'rxjs';
import {
  UwtScenario,
  UwtScenarioName,
  UwtScenarioOutcome,
  UwtScenarioRecord,
  UwtScenarioStepDetail,
  UwtScenarioStepEvent,
  UwtScenarioTelemetryService,
  UwtStepName,
  UwtTelemetryMetadata,
  UwtTelemetryMonitor
} from '@absaoss-cps/ngx-ui-watchtower';
import { LabRun } from './lab-run.service';
import { LabWorkspace } from './lab-workspace.service';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How often the clock moves. */
const TICK_MS = 100;

/** What a step does while it is open; `none`: nothing, it is ended by hand. */
export type LabStepWork = 'insert' | 'read' | 'insert-fails' | 'none';

/** How a scenario can be ended by hand: the methods of its API. */
export type LabEnding = 'complete' | 'fail' | 'incomplete' | 'cancel';

export interface LabLiveOptions {
  name: string;
  /** 0 for no limit. */
  timeoutMs: number;
  feature?: string;
  operation?: string;
  route?: string;
  metadata?: UwtTelemetryMetadata;
  /** How long before Start the task began. */
  beganEarlierMs: number;
  parentScenarioId?: string;
}

/** What identifies a step among its scenario's, in its record and its event. */
export const labStepKey = (step: { name: string; startOffset: number }) =>
  `${step.name}@${step.startOffset}`;

/**
 * The scenario run step by step on the Scenarios page. Kept here, so it goes
 * on while other pages are open; a reload ends it, as it would any scenario,
 * and what it did is still there. All it shows is what the library says: the
 * steps and totals from `toRecord()`, the time from `delta`, and how it ended
 * from `settled$` — a timeout included, which nothing here enforces.
 */
@Injectable({ providedIn: 'root' })
export class LabLiveScenario {
  private readonly scenarios = inject(UwtScenarioTelemetryService);
  private readonly http = inject(HttpClient);
  private readonly run = inject(LabRun);
  private readonly workspace = inject(LabWorkspace);

  private scenario?: UwtScenario;
  private waiting?: Subscription;
  private clock?: ReturnType<typeof setInterval>;

  /** The scenario's record as it stands, then as it was sent. */
  readonly record = this.workspace.signal<UwtScenarioRecord | null>(
    'live.record',
    null
  );

  /** How it was started, for its time limit and to run it again. */
  readonly options = this.workspace.signal<LabLiveOptions | null>(
    'live.options',
    null
  );

  /** How many steps it keeps, by the settings it started with. */
  readonly maxSteps = this.workspace.signal('live.max-steps', 0);
  /** Its time so far, in ms. */
  readonly elapsed = signal(0);
  /** The request the open step waits for, or `''`. */
  readonly requesting = signal('');
  /** The repeated work under way, or `''`. */
  readonly repeating = signal('');
  /** The id of the last one that ended. */
  readonly lastId = this.workspace.signal('live.last-id', '');
  /** What the page shows as its last result, whichever scenario's it is. */
  readonly result = this.workspace.signal('scenarios.readout', '');
  /** How many events it has sent. */
  readonly sent = this.workspace.signal('live.sent', 0);
  /** The steps sent on their own, by {@link labStepKey}. */
  readonly sentSteps = this.workspace.signal<readonly string[]>(
    'live.sent-steps',
    []
  );

  readonly phase = computed(() => {
    const record = this.record();
    return !record ? 'ready' : record.status ? 'ended' : 'running';
  });

  private readonly leftMs = computed(() =>
    Math.max(0, (this.options()?.timeoutMs ?? 0) - this.elapsed())
  );

  /** Whole seconds until the time limit, 0 without one. */
  readonly left = computed(() => Math.ceil(this.leftMs() / 1000));

  /** Whether its time is nearly up: the last fifth, at least 5 s. */
  readonly low = computed(() => {
    const limit = this.options()?.timeoutMs ?? 0;
    return (
      this.phase() === 'running' &&
      limit > 0 &&
      this.leftMs() <= Math.max(5000, limit / 5)
    );
  });

  constructor() {
    const record = this.record();
    if (record && !record.status) {
      // Cut off without an end, as by a crash.
      this.record.set(null);
    }
    this.elapsed.set(record?.delta ?? 0);
    this.scenarios.settled$.pipe(takeUntilDestroyed()).subscribe((record) => {
      if (record.scenarioId === this.scenario?.id) {
        this.stop(record);
      }
    });
    inject(UwtTelemetryMonitor)
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.kind !== 'scenario' && event.kind !== 'scenario-step') {
          return;
        }
        const { payload } = event;
        if (payload.scenarioId !== this.scenario?.id) {
          return;
        }
        this.sent.update((n) => n + 1);
        if (event.kind === 'scenario-step') {
          this.sentSteps.update((keys) => [
            ...keys,
            labStepKey(payload as UwtScenarioStepEvent)
          ]);
        }
      });
  }

  /** One at a time: the one still running, if any, is left alone. */
  start(options: LabLiveOptions): void {
    if (this.phase() === 'running') {
      return;
    }
    const { name, beganEarlierMs, ...rest } = options;
    this.options.set(options);
    this.sent.set(0);
    this.sentSteps.set([]);
    this.maxSteps.set(this.run.config().scenarios.maxSteps);
    this.scenario = this.scenarios.start({
      ...rest,
      // Typed by hand, so not one the schema declares.
      name: name as UwtScenarioName,
      ...(beganEarlierMs > 0 && { startedAt: Date.now() - beganEarlierMs })
    });
    this.refresh();
    this.clock = setInterval(() => this.tick(), TICK_MS);
  }

  /** Back to the start form. */
  clear(): void {
    if (this.phase() === 'ended') {
      this.record.set(null);
    }
  }

  /** Opens a step, which ends the one before it, and does its work. */
  addStep(
    name: string,
    work: LabStepWork,
    metadata?: UwtTelemetryMetadata
  ): void {
    // The next step would mark the one waiting as successful.
    if (this.requesting()) {
      return;
    }
    this.scenario?.step(name as UwtStepName, metadata);
    this.refresh();
    if (work !== 'none') {
      this.request(work);
    }
  }

  endStep(detail: UwtScenarioStepDetail): void {
    this.scenario?.endStep(detail);
    this.refresh();
  }

  failStep(detail: UwtScenarioStepDetail): void {
    this.scenario?.failStep(
      new Error(detail.message ?? 'Failed by hand'),
      detail
    );
    this.refresh();
  }

  /** Times `calls` short calls under one name, one after another. */
  async repeat(name: string, calls: number, ms: number): Promise<void> {
    const scenario = this.scenario;
    if (!scenario || this.repeating()) {
      return;
    }
    this.repeating.set(name);
    for (let call = 0; call < calls && !scenario.isSettled; call++) {
      scenario.aggregateStart(name as UwtStepName);
      await wait(ms);
      scenario.aggregateEnd(name as UwtStepName);
      this.refresh();
    }
    // Ended meanwhile, another may be running its own by now.
    if (scenario === this.scenario) {
      this.repeating.set('');
    }
  }

  setData(metadata: UwtTelemetryMetadata): void {
    this.scenario?.setData(metadata);
    this.refresh();
  }

  end(how: LabEnding, outcome: UwtScenarioOutcome): void {
    this.scenario?.[how](
      how === 'fail'
        ? { ...outcome, error: new Error(outcome.message ?? 'Failed by hand') }
        : outcome
    );
  }

  /** The step's request to the mock backend; its answer ends the step. */
  private request(work: Exclude<LabStepWork, 'none'>): void {
    const { about, answer$ } = this.requestFor(work);
    this.requesting.set(about);
    this.waiting = answer$.subscribe({
      next: (detail) => {
        this.requesting.set('');
        this.endStep(detail);
      },
      error: (error) => {
        this.requesting.set('');
        this.scenario?.failStep(error, {
          reason: 'backend-error',
          message: `The mock backend answered ${error.status || 'nothing'}`
        });
        this.refresh();
      }
    });
  }

  private requestFor(work: Exclude<LabStepWork, 'none'>): {
    about: string;
    answer$: Observable<UwtScenarioStepDetail>;
  } {
    if (work === 'read') {
      return {
        about: 'GET /api/records',
        answer$: this.http
          .get<unknown[]>('/api/records', { params: { delay: 800 } })
          .pipe(
            map(({ length }) => ({
              message: `Read ${length} record${length === 1 ? '' : 's'}`,
              metadata: { records: length }
            }))
          )
      };
    }
    return {
      about: 'POST /api/records',
      answer$: this.http
        .post<{ id: number }>(
          '/api/records',
          {},
          {
            params: {
              delay: 1500,
              ...(work === 'insert-fails' && { status: 500 })
            }
          }
        )
        .pipe(
          map(({ id }) => ({
            message: `Stored as record ${id}`,
            metadata: { recordId: id }
          }))
        )
    };
  }

  private tick(): void {
    const before = Math.floor(this.elapsed() / 1000);
    this.elapsed.set(this.scenario?.delta ?? 0);
    // The record's own times, once a second: ten times would be a blur.
    if (Math.floor(this.elapsed() / 1000) !== before) {
      this.refresh();
    }
  }

  private refresh(): void {
    if (this.scenario && !this.scenario.isSettled) {
      this.elapsed.set(this.scenario.delta);
      this.record.set(this.scenario.toRecord());
    }
  }

  /** It ended, by whatever means: with it go its request and its clock. */
  private stop(record: UwtScenarioRecord): void {
    clearInterval(this.clock);
    this.waiting?.unsubscribe();
    this.requesting.set('');
    this.repeating.set('');
    this.elapsed.set(record.delta);
    this.lastId.set(record.scenarioId);
    this.record.set(record);
    this.result.set(JSON.stringify(record, null, 2));
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  UwtLoggerService,
  UwtScenarioTelemetryService
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent, CpsTextareaComponent } from 'cps-ui-kit';
import { LabLoggerLevelComponent } from '../../lab/lab-logger-level.component';
import { labOff } from '../../lab/lab-options';
import { LabResultsComponent } from '../../lab/lab-results.component';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';
import { LabWorkspace } from '../../lab/lab-workspace.service';
import { parseJsonObject } from '../../lab/lab-json';

@Component({
  selector: 'lab-logging-page',
  imports: [
    CpsButtonComponent,
    CpsTextareaComponent,
    LabLoggerLevelComponent,
    LabResultsComponent,
    LabSettingLinkComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page lab-page--results">
      <h1>Logging</h1>
      <p>
        Records go to the lab's mock log backend. Errors
        {{ config().mirrorErrorsToRum ? 'are also' : "aren't" }} mirrored to RUM
        (mirrorErrorsToRum).
        <lab-setting-link setting="logging.mirrorErrorsToRum" />
      </p>
      <div class="lab-page__cards">
        <div class="lab-card">
          <h2>The <code>lab</code> logger</h2>
          <lab-logger-level logger="lab" />
          <div class="lab-actions">
            <cps-button label="log" (clicked)="lab.log('A lab log line')" />
            <cps-button
              label="warn"
              type="outlined"
              (clicked)="lab.warn('A lab warning')" />
            <cps-button
              label="error, with an Error"
              type="outlined"
              (clicked)="error()" />
          </div>
        </div>
        <div class="lab-card">
          <h2>The <code>noisy</code> logger</h2>
          <lab-logger-level logger="noisy" />
          <div class="lab-actions">
            <cps-button
              [label]="'log (' + noisyLog() + ')'"
              type="outlined"
              (clicked)="noisy.log('Not written')" />
            <cps-button
              [label]="'warn (' + noisyWarn() + ')'"
              (clicked)="noisy.warn('A noisy warning')" />
          </div>
        </div>
        <div class="lab-card">
          <h2>Tied to a scenario</h2>
          <p>
            A warning whose correlationId is a scenario's id: the filter below
            is set to find it.
          </p>
          <div class="lab-actions">
            <cps-button
              label="Log inside a scenario"
              (clicked)="correlated()" />
          </div>
        </div>
        <div class="lab-card">
          <h2>Reading back</h2>
          <!-- cps-textarea can't be hydrated: it's rendered afresh. -->
          <cps-textarea
            ngSkipHydration
            label="Query filter (JSON)"
            placeholder='{ "logger": "lab", "minLevel": "warn", "limit": 20 }'
            width="30rem"
            [rows]="3"
            [value]="filter()"
            [error]="filterError()"
            (valueChanged)="filter.set($event)" />
          <div class="lab-actions">
            <cps-button label="Run query" (clicked)="runQuery()" />
          </div>
        </div>
      </div>
      <lab-results console="debug.debugLogger">
        <pre
          class="lab-readout"
          tabindex="0"
          role="region"
          aria-label="Last result"
          >{{ readout() || 'No query yet.' }}</pre>
      </lab-results>
    </section>
  `
})
export class LoggingPage {
  private readonly workspace = inject(LabWorkspace);
  protected readonly readout = this.workspace.signal('logging.readout', '');
  protected readonly filter = this.workspace.signal(
    'logging.filter',
    '{ "logger": "lab", "limit": 20 }'
  );

  protected readonly filterError = signal('');

  private readonly run = inject(LabRun);
  protected readonly config = computed(() => this.run.config().logging);
  /** The least severe level the noisy logger writes; none with logging off. */
  private readonly noisyLevel = computed(() =>
    labOff(this.run.options(), ['logging']).length > 0
      ? undefined
      : (this.config().levels?.noisy ?? this.config().minLevel)
  );

  protected readonly noisyLog = computed(() =>
    this.noisyLevel() === 'log' ? 'written' : 'dropped'
  );

  protected readonly noisyWarn = computed(() =>
    this.noisyLevel() === 'log' || this.noisyLevel() === 'warn'
      ? 'written'
      : 'dropped'
  );

  private readonly logger = inject(UwtLoggerService);
  protected readonly lab = this.logger.getLogger('lab');
  protected readonly noisy = this.logger.getLogger('noisy');
  private readonly scenarios = inject(UwtScenarioTelemetryService);

  protected error(): void {
    this.lab.error('Saving the order failed', {
      error: new Error('Connection reset'),
      context: 'checkout',
      metadata: { orderId: 'A-1001' }
    });
  }

  protected correlated(): void {
    const scenario = this.scenarios.start({ name: 'lab-correlated' });
    this.lab.warn('Inside a scenario', { correlationId: scenario.id });
    scenario.complete();
    this.filter.set(JSON.stringify({ correlationId: scenario.id }));
  }

  /** Any filter the log provider takes: logger, correlationId, minLevel… */
  protected async runQuery(): Promise<void> {
    const filter = parseJsonObject(this.filter().trim() || '{}');
    this.filterError.set(filter ? '' : 'Not a JSON object.');
    if (filter) {
      const records = await this.logger.query(filter);
      this.readout.set(JSON.stringify(records, null, 2));
    }
  }
}

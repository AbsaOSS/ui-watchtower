import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import {
  UwtBITelemetryService,
  UwtScenarioTelemetryService
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { labOff } from '../../lab/lab-options';
import { LabResultsComponent } from '../../lab/lab-results.component';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';
import { LabWorkspace } from '../../lab/lab-workspace.service';

@Component({
  selector: 'lab-bi-page',
  imports: [CpsButtonComponent, LabResultsComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page lab-page--results">
      <h1>BI events</h1>
      <p>
        {{
          dedupMs() > 0
            ? 'Identical events within ' +
              dedupMs() +
              ' ms are collapsed into one.'
            : 'Identical events are all sent, however close.'
        }}
        <lab-setting-link setting="bi.dedupWindowMs" />
      </p>
      <p>Results shows what was sent, and when it arrived.</p>
      <div class="lab-page__cards">
        <div class="lab-card">
          <h2>Tracking</h2>
          <div class="lab-actions">
            <cps-button label="Track a click" (clicked)="click()" />
            <cps-button
              label="Fire twice at once"
              type="outlined"
              (clicked)="doubleFire()" />
            <cps-button
              label="Feature, tied to a scenario"
              type="outlined"
              (clicked)="feature()" />
          </div>
        </div>
      </div>
      <lab-results console="debug.debugBI">
        <pre
          class="lab-readout"
          tabindex="0"
          role="region"
          aria-label="Last result"
          >{{ readout() || 'Nothing tracked yet.' }}</pre>
      </lab-results>
    </section>
  `
})
export class BIPage {
  protected readonly readout = inject(LabWorkspace).signal('bi.readout', '');

  private readonly run = inject(LabRun);
  protected readonly dedupMs = computed(
    () => this.run.config().bi.dedupWindowMs
  );

  private readonly bi = inject(UwtBITelemetryService);
  private readonly scenarios = inject(UwtScenarioTelemetryService);

  protected click(): void {
    this.bi.track('lab_button_clicked', { button: 'primary', page: 'bi' });
    this.say(
      this.dedupMs() > 0
        ? `lab_button_clicked — click again within ${this.dedupMs()} ms: no second event.`
        : 'lab_button_clicked — click again, however soon: a second event.'
    );
  }

  protected doubleFire(): void {
    this.bi.track('lab_double_fired', { source: 'click-and-keydown' });
    this.bi.track('lab_double_fired', { source: 'click-and-keydown' });
    this.say(
      `lab_double_fired tracked twice — ${this.dedupMs() > 0 ? 'one event is' : 'two events are'} sent.`
    );
  }

  protected feature(): void {
    const scenario = this.scenarios.start({ name: 'lab-happy-path' });
    this.bi.track(
      'lab_feature_used',
      { theme: 'dark' },
      { feature: 'theme-switcher', scenarioId: scenario.id }
    );
    scenario.complete();
    this.say(`lab_feature_used, with scenarioId ${scenario.id}`);
  }

  private say(result: string): void {
    const off = labOff(this.run.options(), ['BI events']).length > 0;
    this.readout.set(
      off ? 'Nothing is sent: BI events are off in this run.' : result
    );
  }
}

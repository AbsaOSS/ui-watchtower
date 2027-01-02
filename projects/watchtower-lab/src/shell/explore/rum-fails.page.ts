import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import {
  UwtBITelemetryService,
  UwtScenarioTelemetryService,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LabBrokerMode } from '../../lab/lab-options';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';
import { LabSettings } from '../../lab/lab-settings.service';
import { LabTopicComponent } from '../../lab/lab-topic.component';

/** The mock broker's answers worth showing first, in plain words. */
const ANSWERS: { mode: LabBrokerMode; label: string; what: string }[] = [
  {
    mode: 'ok',
    label: 'RUM works',
    what: 'RUM starts, and receives what the app sends.'
  },
  {
    mode: 'fail',
    label: 'RUM is down',
    what: "The request for RUM's settings fails. The library tries again later; the app works as before."
  },
  {
    mode: 'null',
    label: 'RUM is switched off',
    what: 'The answer says no RUM. The library leaves RUM off; the app works as before.'
  },
  {
    mode: 'flaky',
    label: 'RUM fails twice, then works',
    what: 'The library tries again, RUM starts, and what was waiting is sent.'
  }
];

const CODE = `// The credentials provider an app writes decides what happens:
class AppRumCredentialsProvider implements UwtRumCredentialsProvider {
  async load() {
    const response = await fetch('/api/rum/init');
    if (!response.ok) {
      throw new Error(\`RUM broker: \${response.status}\`); // tried again later
    }
    const answer = await response.json();
    return answer.enabled ? answer : null; // null: no RUM for this page
  }
}`;

/** Explore: the mock broker's failures, and the app carrying on. */
@Component({
  selector: 'lab-rum-fails-page',
  imports: [CpsButtonComponent, LabSettingLinkComponent, LabTopicComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="When RUM fails"
      lead="RUM can be down, slow or switched off. Telemetry never breaks the app: the library doesn't throw, and tries again where it can."
      [workbench]="{
        path: 'settings/rum-broker',
        label: 'Settings › RUM broker'
      }"
      [match]="match"
      [features]="['scenarios', 'BI events']"
      [code]="code">
      <div class="lab-card">
        <h2>How RUM answers</h2>
        <p>
          Pick how the lab's mock RUM answers: RUM starts again with it, and the
          page stays as it is. Now: {{ now() }}.
        </p>
        <div class="lab-actions">
          @for (answer of answers; track answer.mode) {
            <cps-button
              [label]="answer.label"
              [type]="answer.mode === current() ? 'solid' : 'outlined'"
              (clicked)="settings.set('rum.mode', answer.mode)" />
          }
        </div>
        <p>
          {{ what() }}
          <lab-setting-link setting="rum.mode" label="More answers" />
        </p>
      </div>
      <div class="lab-card">
        <h2>Use the app</h2>
        <p>
          A checkout and a feature-usage event: see whether they reach RUM, and
          that the page carries on either way.
        </p>
        <div class="lab-actions">
          <cps-button label="Check out" (clicked)="checkOut()" />
        </div>
      </div>
    </lab-topic>
  `
})
export class RumFailsPage {
  protected readonly code = CODE;
  protected readonly answers = ANSWERS;
  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.kind === 'scenario' || event.kind === 'bi';

  protected readonly settings = inject(LabSettings);
  private readonly options = inject(LabRun).options;
  /** How the mock broker answers. */
  protected readonly current = computed(() => this.options().rum.mode);

  private readonly answer = computed(() =>
    ANSWERS.find(({ mode }) => mode === this.current())
  );

  protected readonly now = computed(
    () => this.answer()?.label ?? `the broker's "${this.current()}" answer`
  );

  protected readonly what = computed(() => this.answer()?.what ?? '');

  private readonly scenarios = inject(UwtScenarioTelemetryService);
  private readonly bi = inject(UwtBITelemetryService);

  protected checkOut(): void {
    const checkout = this.scenarios.start({ name: 'checkout' });
    checkout.step('pay');
    checkout.complete();
    this.bi.track('theme_changed', { theme: 'dark' });
  }
}

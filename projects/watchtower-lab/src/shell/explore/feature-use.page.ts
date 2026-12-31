import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  UWT_BI_TELEMETRY_CONFIG,
  UWT_DEFAULT_TELEMETRY_CONFIG,
  UwtBITelemetryService,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LAB_OPTIONS, labWithSetting } from '../../lab/lab-options';
import { LabTopicComponent } from '../../lab/lab-topic.component';
import { LabTrySettingComponent } from '../../lab/lab-try-setting.component';

const CODE = `inject(UwtBITelemetryService).track('theme_changed', { theme: 'dark' });

// The same event again within 400 ms is counted once:
// set withBIEvents({ dedupWindowMs }) to change the window, 0 to turn it off.`;

/** Explore: BI events, as counting what people use. */
@Component({
  selector: 'lab-feature-use-page',
  imports: [CpsButtonComponent, LabTopicComponent, LabTrySettingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Feature usage"
      lead="A feature-usage event — a BI event, in the library — counts something people do, such as changing the theme, with a few details about it."
      [workbench]="{ path: 'bi', label: 'BI events' }"
      [match]="match"
      [features]="['BI events']"
      [code]="code">
      <div class="lab-card">
        <h2>A theme switch</h2>
        <p>
          A double-click sends the same event twice at once:
          {{ dedupOn ? 'it is counted once.' : 'both are counted.' }}
        </p>
        <div class="lab-actions">
          <cps-button label="Change the theme" (clicked)="change()" />
          <cps-button
            label="Double-click it"
            type="outlined"
            (clicked)="doubleClick()" />
        </div>
      </div>
      <lab-try-setting
        [label]="'Count a repeat within ' + dedupMs + ' ms once'"
        hint="Off, a double-click sends two events."
        setting="bi.dedupWindowMs"
        [on]="dedupOn"
        [options]="withDedup" />
    </lab-topic>
  `
})
export class FeatureUsePage {
  protected readonly code = CODE;
  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.kind === 'bi';

  private readonly options = inject(LAB_OPTIONS);
  private readonly window = inject(UWT_BI_TELEMETRY_CONFIG).dedupWindowMs;
  protected readonly dedupOn = this.window > 0;
  /** This run's, or off, what turning it on goes back to. */
  protected readonly dedupMs =
    this.window || UWT_DEFAULT_TELEMETRY_CONFIG.bi.dedupWindowMs;

  protected readonly withDedup = (on: boolean) =>
    labWithSetting(this.options, 'bi', 'dedupWindowMs', on ? undefined : 0);

  private readonly bi = inject(UwtBITelemetryService);
  private theme: 'dark' | 'light' = 'light';

  protected change(): void {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    this.bi.track('theme_changed', { theme: this.theme });
  }

  protected doubleClick(): void {
    this.bi.track('theme_changed', { theme: this.theme });
    this.bi.track('theme_changed', { theme: this.theme });
  }
}

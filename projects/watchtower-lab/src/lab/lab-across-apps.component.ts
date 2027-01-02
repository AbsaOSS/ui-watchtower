import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import { UwtScenarioTelemetryService } from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { labSendToFragment } from './lab-channel';
import { LabOffComponent } from './lab-off.component';
import { labOff } from './lab-options';
import { LabRun } from './lab-run.service';

/** How long the shell's scenario goes on after it is handed over, in ms. */
const PARENT_MS = 500;

/**
 * A scenario the shell starts and the embedded application goes on with: a
 * scenario can't cross to another app, but its id can.
 */
@Component({
  selector: 'lab-across-apps',
  imports: [CpsButtonComponent, LabOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lab-card">
      <h2>One scenario across both apps</h2>
      <p>
        Starts lab-parent here, and sends its id to the embedded application.
        That one starts fragment-scenario with the id as its parentScenarioId,
        which joins the two records.
      </p>
      <div class="lab-actions">
        <cps-button
          label="Run one across both apps"
          [disabled]="off()"
          (clicked)="run()" />
      </div>
      <lab-off [of]="['scenarios']" />
      <p role="status">{{ said() }}</p>
    </div>
  `
})
export class LabAcrossAppsComponent {
  private readonly options = inject(LabRun).options;
  protected readonly off = computed(
    () => labOff(this.options(), ['scenarios']).length > 0
  );

  protected readonly said = signal('');

  private readonly scenarios = inject(UwtScenarioTelemetryService);

  protected run(): void {
    const parent = this.scenarios.start({ name: 'lab-parent' });
    labSendToFragment({ scenarioId: parent.id });
    // Nothing answers here: the application may still be loading, or closed.
    this.said.set(
      `lab-parent started, and its id sent: ${parent.id}. If the embedded application is running, it shows the same id.`
    );
    setTimeout(() => parent.complete(), PARENT_MS);
  }
}

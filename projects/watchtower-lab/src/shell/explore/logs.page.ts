import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  UwtLoggerService,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LAB_OPTIONS, labWithSetting } from '../../lab/lab-options';
import { LabTopicComponent } from '../../lab/lab-topic.component';
import { LabTrySettingComponent } from '../../lab/lab-try-setting.component';

const CODE = `const log = inject(UwtLoggerService).getLogger('checkout');

log.warn('The payment took a second try', { metadata: { attempt: 2 } });
log.error('Saving the order failed', { error });

// Errors go to RUM too with withLogging({ mirrorErrorsToRum: true }).`;

/** Explore: logging, and errors mirrored to RUM. */
@Component({
  selector: 'lab-logs-page',
  imports: [CpsButtonComponent, LabTopicComponent, LabTrySettingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Logs and errors"
      lead="A log line records what the app noticed. It goes to the app's log backend; an error can go to RUM too, where it sits beside the session it happened in."
      [workbench]="{ path: 'logging', label: 'Logging' }"
      [match]="match"
      [code]="code">
      <div class="lab-card">
        <h2>A checkout's logs</h2>
        <div class="lab-actions">
          <cps-button label="Something odd happened" (clicked)="warn()" />
          <cps-button
            label="Something broke"
            type="outlined"
            (clicked)="error()" />
        </div>
        <p>The first logs a warning, the second an error.</p>
      </div>
      <lab-try-setting
        label="Send errors to RUM too"
        hint="Off, an error goes to the log backend only."
        [on]="mirrorOn"
        [options]="withMirror" />
    </lab-topic>
  `
})
export class LogsPage {
  protected readonly code = CODE;
  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.kind === 'log' || event.kind === 'error';

  private readonly options = inject(LAB_OPTIONS);
  // The lab mirrors errors unless its overlay says otherwise.
  protected readonly mirrorOn =
    this.options.config.logging?.mirrorErrorsToRum !== false;

  protected readonly withMirror = (on: boolean) =>
    labWithSetting(
      this.options,
      'logging',
      'mirrorErrorsToRum',
      on ? undefined : false
    );

  private readonly log = inject(UwtLoggerService).getLogger('checkout');

  protected warn(): void {
    this.log.warn('The payment took a second try', {
      metadata: { attempt: 2 }
    });
  }

  protected error(): void {
    this.log.error('Saving the order failed', {
      error: new Error('Connection reset')
    });
  }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  UwtLoggerService,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LabLoggerLevelComponent } from '../../lab/lab-logger-level.component';
import { LAB_OPTIONS, labWithSetting } from '../../lab/lab-options';
import { LabTopicComponent } from '../../lab/lab-topic.component';
import { LabTrySettingComponent } from '../../lab/lab-try-setting.component';

const CODE = `const logger = inject(UwtLoggerService).getLogger('checkout');

logger.log('The order was placed', { metadata: { items: 3 } });
logger.warn('The payment took a second try', { metadata: { attempt: 2 } });
logger.error('Saving the order failed', { error });

// Errors go to RUM too with withLogging({ mirrorErrorsToRum: true }).`;

/** Explore: logging, and errors mirrored to RUM. */
@Component({
  selector: 'lab-logs-page',
  imports: [
    CpsButtonComponent,
    LabLoggerLevelComponent,
    LabTopicComponent,
    LabTrySettingComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Feature logs"
      lead="A log line records what the app noticed. It goes to the app's log backend; an error can go to RUM too, where it sits beside the session it happened in."
      [workbench]="{ path: 'logging', label: 'Logging' }"
      [match]="match"
      [features]="['logging']"
      [code]="code">
      <div class="lab-card">
        <h2>A checkout's logs</h2>
        <div class="lab-actions">
          <cps-button label="Something happened" (clicked)="info()" />
          <cps-button
            label="Something odd happened"
            type="outlined"
            (clicked)="warn()" />
          <cps-button
            label="Something broke"
            type="outlined"
            (clicked)="error()" />
        </div>
        <p>
          In order, the levels are <code>log</code> (for information),
          <code>warn</code> and <code>error</code>.
        </p>
        <lab-logger-level logger="checkout" />
      </div>
      <lab-try-setting
        label="Send errors to RUM too"
        hint="Off, an error goes to the log backend only."
        setting="logging.mirrorErrorsToRum"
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

  protected info(): void {
    this.log.log('The order was placed', { metadata: { items: 3 } });
  }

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

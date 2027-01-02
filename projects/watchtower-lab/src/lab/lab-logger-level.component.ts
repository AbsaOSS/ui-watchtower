import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input
} from '@angular/core';
import { UwtLoggerName, UwtLogLevel } from '@absaoss-cps/ngx-ui-watchtower';
import { labOff } from './lab-options';
import { LabRun } from './lab-run.service';
import { LabSettingLinkComponent } from './lab-setting-link.component';

const WRITES: Record<UwtLogLevel, string> = {
  log: 'everything is written',
  warn: 'only warnings and errors are written',
  error: 'only errors are written'
};

/**
 * What a logger writes in this run, by its own level or else the minimum
 * one, with a link to whichever decides it. Nothing with logging off: no
 * level matters then.
 */
@Component({
  selector: 'lab-logger-level',
  imports: [LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (on()) {
      <p>
        This logger's level is <code>{{ level() }}</code
        >: {{ writes() }}.
        <lab-setting-link [setting]="setting()" />
      </p>
    }
  `
})
export class LabLoggerLevelComponent {
  readonly logger = input.required<UwtLoggerName>();

  private readonly run = inject(LabRun);
  private readonly config = computed(() => this.run.config().logging);
  protected readonly on = computed(
    () => labOff(this.run.options(), ['logging']).length === 0
  );

  private readonly own = computed(() => this.config().levels?.[this.logger()]);
  protected readonly level = computed(
    () => this.own() ?? this.config().minLevel
  );

  protected readonly writes = computed(() => WRITES[this.level()]);
  protected readonly setting = computed(() =>
    this.own() ? 'logging.levels' : 'logging.minLevel'
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input
} from '@angular/core';
import { CpsSwitchComponent } from 'cps-ui-kit';
import { LabSettingLinkComponent } from './lab-setting-link.component';
import { LabSettings } from './lab-settings.service';

/**
 * One library setting, switched on or off in Explore. Like Settings, it
 * applies at once, and shows there as modified.
 */
@Component({
  selector: 'lab-try-setting',
  imports: [CpsSwitchComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lab-card">
      <h2>Try a setting</h2>
      <cps-switch
        [label]="label()"
        [value]="on()"
        (valueChanged)="turn($event)" />
      <p>
        {{ hint() }}
        <lab-setting-link [setting]="setting()" label="See it in Settings" />
      </p>
    </div>
  `
})
export class LabTrySettingComponent {
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  /** The setting, by its id: `bi.dedupWindowMs`. */
  readonly setting = input.required<string>();
  /** Whether the setting is on. */
  readonly on = input.required<boolean>();
  /** Its value when off; on, it has the lab's default. */
  readonly off = input.required<unknown>();

  private readonly settings = inject(LabSettings);

  protected turn(on: boolean): void {
    this.settings.set(this.setting(), on ? undefined : this.off());
  }
}

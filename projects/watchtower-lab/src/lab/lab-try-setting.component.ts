import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  inject,
  input,
  linkedSignal
} from '@angular/core';
import { CpsButtonComponent, CpsSwitchComponent } from 'cps-ui-kit';
import { LabOptions, labSearch } from './lab-options';
import { LabSettingLinkComponent } from './lab-setting-link.component';

/**
 * One library setting, switched on or off in Explore. Like Settings, it
 * applies with a reload, as an app reads its configuration at startup; it
 * shows in Settings as modified afterwards.
 */
@Component({
  selector: 'lab-try-setting',
  imports: [CpsButtonComponent, CpsSwitchComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lab-card">
      <h2>Try a setting</h2>
      <cps-switch
        [label]="label()"
        [value]="draft()"
        (valueChanged)="draft.set($event)" />
      <p>
        {{ hint() }}
        <lab-setting-link [setting]="setting()" label="See it in Settings" />
      </p>
      @if (draft() !== on()) {
        <div class="lab-actions">
          <cps-button label="Apply and reload" (clicked)="apply()" />
          <span class="lab-note">It applies once the page reloads.</span>
        </div>
      }
    </div>
  `
})
export class LabTrySettingComponent {
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  /** The setting, by its id: `bi.dedupWindowMs`. */
  readonly setting = input.required<string>();
  /** Whether the setting is on in this run. */
  readonly on = input.required<boolean>();
  /** The lab's options with the setting switched to `on`. */
  readonly options = input.required<(on: boolean) => LabOptions>();

  protected readonly draft = linkedSignal(() => this.on());

  private readonly location = inject(DOCUMENT).location;

  protected apply(): void {
    this.location.assign(
      this.location.pathname + labSearch(this.options()(this.draft()))
    );
  }
}

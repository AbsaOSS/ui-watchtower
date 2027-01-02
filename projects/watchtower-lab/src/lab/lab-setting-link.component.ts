import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LAB_SETTINGS_BY_ID } from './lab-settings-fields';

/**
 * From a page to one setting, shown in its section of Settings: beside a
 * value the page names, or beside what the setting keeps from working. Its
 * name goes on with the setting's, for screen readers, which may list links
 * without the text around them. Closing Settings gives it the focus back:
 * the shell finds it by `data-setting`.
 */
@Component({
  selector: 'lab-setting-link',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a
    [attr.data-setting]="setting()"
    [routerLink]="'/settings/' + place().section.path"
    [fragment]="setting()"
    queryParamsHandling="preserve"
    >{{ label()
    }}<span class="cps-sr-only">
      ({{ place().field.label }}, in Settings)</span
    ></a
  >`
})
export class LabSettingLinkComponent {
  /** The setting, by its id: `bi.dedupWindowMs`. */
  readonly setting = input.required<string>();
  readonly label = input('Change');

  protected readonly place = computed(() =>
    LAB_SETTINGS_BY_ID.get(this.setting())!
  );
}

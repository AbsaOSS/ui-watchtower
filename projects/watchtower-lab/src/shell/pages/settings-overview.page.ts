import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LabSettingsDraft } from '../../lab/lab-settings-draft.service';
import { LAB_SETTINGS_APPLIES } from '../../lab/lab-settings-fields';

/**
 * Settings' first page: what is waiting to be applied, and what this load
 * runs with otherwise than the lab's defaults — each to undo or reset, or
 * every one reset at once.
 */
@Component({
  selector: 'lab-settings-overview',
  imports: [CpsButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page">
      <h1>Overview</h1>
      <p>
        What the next load runs with, by section: how the lab starts, the
        library's settings and the mock backend's answers. Changes wait until
        they are applied, all together, with a reload; the debug flags apply at
        once. A link carries only what is kept in the URL.
      </p>

      <div class="lab-card">
        <h2>Not applied yet</h2>
        @if (draft.changes().length) {
          <ul class="lab-changes">
            @for (change of draft.changes(); track change.id) {
              <li>
                <a
                  [routerLink]="['/settings', change.section.path]"
                  [fragment]="change.id"
                  queryParamsHandling="preserve"
                  >{{ change.section.label }} › {{ change.label }}</a
                >
                @if (change.from || change.to) {
                  <span class="lab-changes__values"
                    >{{ change.from }} → {{ change.to }}</span
                  >
                }
                <cps-button
                  type="borderless"
                  size="xsmall"
                  label="Undo"
                  [ariaLabel]="'Undo ' + change.label"
                  (clicked)="change.revert()" />
              </li>
            }
          </ul>
        } @else {
          <p>Nothing: every section is as applied.</p>
        }
      </div>

      <div class="lab-card">
        <h2>Different from the lab's defaults</h2>
        @if (draft.modified().length) {
          <p>
            Reset puts one back, Reset all every one, to apply with the rest; a
            debug flag goes back at once.
          </p>
          @for (place of modifiedByPlace(); track place.id) {
            <h3 [id]="place.id">{{ place.kept }}</h3>
            <ul class="lab-changes" [attr.aria-labelledby]="place.id">
              @for (setting of place.settings; track setting.id) {
                <li>
                  <a
                    [routerLink]="['/settings', setting.section.path]"
                    [fragment]="setting.id"
                    queryParamsHandling="preserve"
                    >{{ setting.section.label }} › {{ setting.label }}</a
                  >
                  <span class="lab-changes__values"
                    >{{ setting.from }} → {{ setting.to }}</span
                  >
                  <cps-button
                    type="borderless"
                    size="xsmall"
                    label="Reset"
                    [ariaLabel]="
                      'Reset ' + setting.label + ' to the lab default'
                    "
                    (clicked)="setting.revert()" />
                </li>
              }
            </ul>
          }
          <div class="lab-actions">
            <cps-button
              label="Reset all to the lab's defaults"
              type="outlined"
              (clicked)="draft.resetAll()" />
          </div>
        } @else {
          <p>Nothing: this load runs as the lab does by default.</p>
        }
      </div>
    </section>
  `
})
export class SettingsOverviewPage {
  protected readonly draft = inject(LabSettingsDraft);

  protected readonly modifiedByPlace = computed(() =>
    Object.entries(LAB_SETTINGS_APPLIES)
      .map(([applies, { kept }]) => ({
        id: `lab-kept-${applies}`,
        kept,
        settings: this.draft
          .modified()
          .filter((setting) => setting.section.applies === applies)
      }))
      .filter((place) => place.settings.length > 0)
  );
}

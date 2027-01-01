import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CpsButtonComponent } from 'cps-ui-kit';
import { filter } from 'rxjs';
import {
  modeEntry,
  telemetriesEntry
} from '../../lab/lab-modified-settings.service';
import { LabRumCredentialsProvider } from '../../lab/lab-rum-credentials.provider';
import { LabSettingsDraft } from '../../lab/lab-settings-draft.service';
import { LAB_SETTINGS_APPLIES } from '../../lab/lab-settings-fields';
import {
  LabBrokerMode,
  LabTelemetry,
  LabWire
} from '../../lab/lab-wire.service';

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

      <div #modified class="lab-card">
        <h2 tabindex="-1">Different from the lab's defaults</h2>
        @for (answer of answers(); track answer.id) {
          <p>
            {{ answer.section.label }} › {{ answer.label }}: this load runs with
            {{ answer.from }}, the next one with {{ answer.to }}.
          </p>
        }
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
        } @else if (!answers().length) {
          <p>Nothing: this load runs as the lab does by default.</p>
        }
      </div>
    </section>
  `
})
export class SettingsOverviewPage {
  protected readonly draft = inject(LabSettingsDraft);
  private readonly wire = inject(LabWire);
  private readonly startup = inject(LabRumCredentialsProvider).startup;
  private readonly modified =
    viewChild.required<ElementRef<HTMLElement>>('modified');

  /**
   * What the mock broker answered this load, where it has been set otherwise
   * since: in another tab, or by a reset. The list below has the new answer.
   */
  protected readonly answers = computed(() => {
    const startup = this.startup();
    return startup && this.wire.polled()
      ? [
          modeEntry(startup.mode as LabBrokerMode, this.wire.brokerMode()),
          telemetriesEntry(
            startup.telemetries as readonly LabTelemetry[] | null,
            this.wire.telemetries()
          )
        ].filter(({ from, to }) => from !== to)
      : [];
  });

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

  constructor() {
    const injector = inject(Injector);
    // Opened from the header's Changed settings, which asks for this list.
    inject(ActivatedRoute)
      .fragment.pipe(
        filter((fragment) => fragment === 'modified'),
        takeUntilDestroyed()
      )
      .subscribe(() => afterNextRender(() => this.reveal(), { injector }));
  }

  /** Brings the list of what differs into view, its title into focus. */
  private reveal(): void {
    const card = this.modified().nativeElement;
    card.scrollIntoView({ block: 'start' });
    card.querySelector('h2')?.focus({ preventScroll: true });
  }
}

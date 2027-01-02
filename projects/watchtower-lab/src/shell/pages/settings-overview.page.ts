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
import { LabSettings } from '../../lab/lab-settings.service';
import { LAB_SETTINGS_KEPT } from '../../lab/lab-settings-fields';

/**
 * Settings' first page: how changes work, and the settings other than the
 * lab's defaults — each to reset, or every one at once.
 */
@Component({
  selector: 'lab-settings-overview',
  imports: [CpsButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page">
      <h1>Overview</h1>
      <p>
        A change applies at once, and the page stays as it is. Only the part of
        the library it is for starts again; a scenario running, or an open Event
        Inspector, goes on as it started. A link to any page carries the
        settings kept in the URL.
      </p>

      <div #modified class="lab-card">
        <h2 tabindex="-1">Different from the lab's defaults</h2>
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
                  [ariaLabel]="'Reset ' + setting.label + ' to the lab default'"
                  (clicked)="reset(setting.id)" />
              </li>
            }
          </ul>
        } @empty {
          <p role="status">
            {{
              settings.canUndoReset()
                ? "Every setting is back at the lab's default."
                : 'Nothing: the lab runs as it does by default.'
            }}
          </p>
        }
        @if (settings.modified().length) {
          <div class="lab-actions">
            <cps-button
              label="Reset all to the lab's defaults"
              type="outlined"
              (clicked)="resetAll()" />
          </div>
        } @else if (settings.canUndoReset()) {
          <div class="lab-actions">
            <cps-button label="Undo" type="outlined" (clicked)="undo()" />
          </div>
        }
      </div>
    </section>
  `
})
export class SettingsOverviewPage {
  protected readonly settings = inject(LabSettings);
  private readonly injector = inject(Injector);
  private readonly modified =
    viewChild.required<ElementRef<HTMLElement>>('modified');

  protected readonly modifiedByPlace = computed(() =>
    Object.entries(LAB_SETTINGS_KEPT)
      .map(([place, kept]) => ({
        id: `lab-kept-${place}`,
        kept,
        settings: this.settings
          .modified()
          .filter(({ section }) => section.kept === place)
      }))
      .filter((place) => place.settings.length > 0)
  );

  constructor() {
    // Opened from the header's Changed settings, which asks for this list.
    inject(ActivatedRoute)
      .fragment.pipe(
        filter((fragment) => fragment === 'modified'),
        takeUntilDestroyed()
      )
      .subscribe(() =>
        afterNextRender(
          () => {
            this.modified().nativeElement.scrollIntoView({ block: 'start' });
            this.focusTitle();
          },
          { injector: this.injector }
        )
      );
  }

  // Each button goes with its click: the focus stays with the list.

  protected reset(id: string): void {
    this.settings.set(id, undefined);
    this.focusTitle();
  }

  protected resetAll(): void {
    this.settings.resetAll();
    this.focusTitle();
  }

  protected undo(): void {
    this.settings.undoReset();
    this.focusTitle();
  }

  private focusTitle(): void {
    this.modified()
      .nativeElement.querySelector('h2')
      ?.focus({ preventScroll: true });
  }
}

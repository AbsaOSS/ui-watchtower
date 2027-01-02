import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input
} from '@angular/core';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LabSettings } from './lab-settings.service';

/** Puts the focus in a setting's control, its first when it has several. */
export function labFocusControl(field: Element | null): void {
  field
    ?.querySelector<HTMLElement>('input, textarea, [role="combobox"], button')
    ?.focus({ preventScroll: true });
}

/**
 * Under a setting's control, while it is other than the lab's default: that
 * default, and a Reset.
 */
@Component({
  selector: 'lab-setting-state',
  imports: [CpsButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'lab-setting-state' },
  template: `
    @if (modified(); as modified) {
      <span class="lab-setting-state__tag">Modified</span>
      <span class="lab-setting-state__default"
        >Lab default: {{ modified.from }}</span
      >
      <cps-button
        type="borderless"
        size="xsmall"
        label="Reset"
        [ariaLabel]="'Reset ' + modified.label + ' to the lab default'"
        (clicked)="reset()" />
    }
  `
})
export class LabSettingStateComponent {
  /** The setting, by its id. */
  readonly setting = input.required<string>();

  private readonly settings = inject(LabSettings);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly modified = computed(() =>
    this.settings.modifiedById().get(this.setting())
  );

  protected reset(): void {
    this.settings.set(this.setting(), undefined);
    // Its button goes: the focus stays with the setting.
    labFocusControl(this.host.nativeElement.parentElement);
  }
}

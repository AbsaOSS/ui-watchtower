import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input
} from '@angular/core';
import { CpsTextareaComponent } from 'cps-ui-kit';
import { labCheckConfig } from './lab-config-check';
import { parseJsonObject } from './lab-json';
import { LabSettings } from './lab-settings.service';
import { LabWorkspace } from './lab-workspace.service';

/** What was typed, and the settings it belongs to, as JSON. */
const NOTHING = { text: '', settings: '' };

/**
 * All of the library's settings, or of the mock broker's, as JSON to edit.
 * They apply while it reads as settings; otherwise it says why not, and the
 * ones before stay. What is typed is kept until they change elsewhere.
 */
@Component({
  selector: 'lab-json-setting',
  imports: [CpsTextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- cps-textarea can't be hydrated: it's rendered afresh. -->
    <cps-textarea
      ngSkipHydration
      [label]="label()"
      [hint]="hint()"
      [rows]="rows()"
      [value]="text()"
      [error]="problem() && 'Not applied. ' + problem()"
      (valueChanged)="edit($event)" />
  `
})
export class LabJsonSettingComponent {
  readonly part = input.required<'config' | 'broker'>();
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly rows = input(3);

  private readonly settings = inject(LabSettings);
  private readonly workspace = inject(LabWorkspace);
  private readonly typed = {
    config: this.workspace.signal('settings.config', NOTHING),
    broker: this.workspace.signal('settings.broker', NOTHING)
  };

  private readonly value = computed(() => this.settings[this.part()]());

  protected readonly text = computed(() => {
    const { text, settings } = this.typed[this.part()]();
    return settings === JSON.stringify(this.value())
      ? text
      : JSON.stringify(this.value(), null, 2);
  });

  protected readonly problem = computed(() => this.problemIn(this.text()));

  protected edit(text: string): void {
    const settings = this.problemIn(text) ? undefined : parse(text);
    this.typed[this.part()].set({
      text,
      settings: JSON.stringify(settings ?? this.value())
    });
    if (settings) {
      this.settings.setAll(this.part(), settings);
    }
  }

  private problemIn(text: string): string {
    const settings = parse(text);
    return !settings
      ? 'Not a JSON object.'
      : this.part() === 'config'
        ? labCheckConfig(settings, this.settings.known)
        : '';
  }
}

/** Nothing at all is no settings. */
function parse(text: string) {
  return parseJsonObject(text.trim() || '{}');
}

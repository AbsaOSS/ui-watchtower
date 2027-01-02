import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  CpsInputComponent,
  CpsSelectComponent,
  CpsSwitchComponent,
  CpsTextareaComponent
} from 'cps-ui-kit';
import { LabJsonSettingComponent } from '../../lab/lab-json-setting.component';
import { LabLoggerLevelsComponent } from '../../lab/lab-logger-levels.component';
import { LAB_TELEMETRIES, LabTelemetry } from '../../lab/lab-options';
import { LabRun } from '../../lab/lab-run.service';
import {
  labFocusControl,
  LabSettingStateComponent
} from '../../lab/lab-setting-state.component';
import { LabSettings } from '../../lab/lab-settings.service';
import {
  LAB_SETTINGS_KEPT,
  LabField,
  labFieldLabel,
  labSettingId,
  LabSettingsSection
} from '../../lab/lab-settings-fields';
import {
  LabShortcut,
  LabShortcutsComponent
} from '../../lab/lab-shortcuts.component';

/** The library's default telemetries, where an edited list starts. */
const DEFAULT_TELEMETRIES: LabTelemetry[] = ['errors', 'performance', 'http'];

/**
 * One section of Settings: its controls, which apply at once, each with what
 * it does and whether it is other than the lab's default. The setting a
 * search led to, named in the address's fragment, is shown and focused.
 */
@Component({
  selector: 'lab-settings-section',
  imports: [
    CpsInputComponent,
    CpsSelectComponent,
    CpsSwitchComponent,
    CpsTextareaComponent,
    LabJsonSettingComponent,
    LabLoggerLevelsComponent,
    LabSettingStateComponent,
    LabShortcutsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page">
      <div class="lab-settings__title">
        <h1>{{ section.label }}</h1>
        @if (kept) {
          <span class="lab-settings__kept">{{ kept }}</span>
        }
      </div>
      <p>{{ section.lead }}</p>

      @if (section.fields.length) {
        <div class="lab-card">
          <div class="lab-fields">
            @for (field of section.fields; track id(field)) {
              <div
                class="lab-field"
                [id]="'setting-' + id(field)"
                [class.lab-field-wide]="
                  field.kind === 'levels' || field.kind === 'shortcuts'
                "
                [class.lab-field--found]="found() === id(field)">
                @switch (field.kind) {
                  @case ('switch') {
                    <cps-switch
                      [label]="label(field)"
                      [value]="!!value(field)"
                      (valueChanged)="set(field, $event)" />
                    <p class="lab-field__help">{{ field.help }}</p>
                  }
                  @case ('number') {
                    <cps-input
                      type="number"
                      [label]="label(field)"
                      [hint]="field.help"
                      width="26rem"
                      [value]="'' + value(field)"
                      (valueChanged)="setNumber(field, $event)" />
                  }
                  @case ('text') {
                    <cps-input
                      [label]="label(field)"
                      [hint]="field.help"
                      width="26rem"
                      [value]="'' + (value(field) ?? '')"
                      (valueChanged)="set(field, $event, true)" />
                  }
                  @case ('select') {
                    <cps-select
                      [label]="label(field)"
                      [hint]="field.help"
                      [options]="selectOptions(field)"
                      [returnObject]="false"
                      [value]="'' + value(field)"
                      width="26rem"
                      (valueChanged)="set(field, $event)" />
                  }
                  @case ('multi') {
                    <cps-select
                      [label]="label(field)"
                      [hint]="field.help"
                      [options]="selectOptions(field)"
                      [returnObject]="false"
                      [multiple]="true"
                      [chips]="true"
                      [value]="list(value(field))"
                      width="26rem"
                      (valueChanged)="set(field, $event)" />
                  }
                  @case ('lines') {
                    <!-- cps-textarea can't be hydrated: it's rendered afresh. -->
                    <cps-textarea
                      ngSkipHydration
                      [label]="label(field)"
                      [hint]="field.help"
                      [rows]="3"
                      width="26rem"
                      [value]="
                        list(value(field)).join(
                          '
'
                        )
                      "
                      (valueChanged)="setLines(field, $event)" />
                  }
                  @case ('levels') {
                    <p class="lab-field-wide__label">{{ label(field) }}</p>
                    <p class="lab-field__help">{{ field.help }}</p>
                    <lab-logger-levels
                      [levels]="levelsOf(value(field))"
                      (changed)="set(field, $event)" />
                  }
                  @case ('shortcuts') {
                    <p class="lab-field-wide__label">{{ label(field) }}</p>
                    <p class="lab-field__help">{{ field.help }}</p>
                    <lab-shortcuts
                      [shortcuts]="shortcutsOf(value(field))"
                      (changed)="set(field, $event)" />
                  }
                  @case ('telemetries') {
                    <cps-switch
                      label="The library's default"
                      [value]="telemetries() === null"
                      (valueChanged)="
                        set(field, $event ? null : defaultTelemetries)
                      " />
                    <p class="lab-field__help">{{ field.help }}</p>
                    @if (telemetries(); as chosen) {
                      <cps-select
                        label="Telemetries"
                        placeholder="None"
                        [options]="telemetryOptions"
                        [returnObject]="false"
                        [multiple]="true"
                        [selectAll]="true"
                        [chips]="true"
                        [value]="chosen"
                        width="26rem"
                        (valueChanged)="set(field, $event)" />
                    }
                  }
                }
                <lab-setting-state [setting]="id(field)" />
              </div>
            }
          </div>
          @if (section.path === 'app-monitor') {
            <lab-json-setting
              class="lab-field"
              part="broker"
              label="Laid over the app monitor config (JSON)"
              hint="The endpoint is always the lab's own." />
          }
        </div>
      }

      @switch (section.path) {
        @case ('json') {
          <div class="lab-card">
            <lab-json-setting
              part="config"
              label="Settings (JSON)"
              hint="Patterns are RegExp sources; the one value transform is mask-order-ids."
              [rows]="12" />
          </div>
        }
        @case ('effective') {
          <div class="lab-card">
            <pre
              class="lab-readout"
              tabindex="0"
              role="region"
              aria-label="Settings in effect"
              >{{ effective() }}</pre>
          </div>
        }
      }
    </section>
  `
})
export class SettingsSectionPage {
  private readonly settings = inject(LabSettings);
  private readonly run = inject(LabRun);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly section: LabSettingsSection =
    this.route.snapshot.data.section;

  protected readonly kept =
    this.section.kept && LAB_SETTINGS_KEPT[this.section.kept];

  /** What the library was given, read back from its tokens. */
  protected readonly effective = computed(() =>
    JSON.stringify(this.run.config(), readable, 2)
  );

  protected readonly telemetries = computed(
    () => this.run.options().rum.telemetries
  );

  protected readonly defaultTelemetries = DEFAULT_TELEMETRIES;

  /** The setting a search led to, by its id. */
  protected readonly found = signal<string | null>(null);

  protected readonly id = labSettingId;
  protected readonly label = labFieldLabel;
  protected readonly telemetryOptions = LAB_TELEMETRIES.map((t) => ({
    label: t,
    value: t
  }));

  constructor() {
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe((id) => {
      this.found.set(id);
      if (id) {
        afterNextRender(() => this.reveal(id), { injector: this.injector });
      }
    });
  }

  protected value(field: LabField): unknown {
    return this.settings.value(labSettingId(field));
  }

  protected set(field: LabField, value: unknown, typing = false): void {
    this.settings.set(labSettingId(field), value, typing);
  }

  protected setNumber(field: LabField, value: unknown): void {
    const number = Number(value);
    if (value !== '' && Number.isFinite(number)) {
      this.set(field, number, true);
    }
  }

  /** A text of lines as the list it stands for: blank lines are none. */
  protected setLines(field: LabField, text: string): void {
    const lines = text.split('\n').map((line) => line.trim());
    this.set(field, lines.filter(Boolean), true);
  }

  protected selectOptions(field: LabField): { label: string; value: string }[] {
    return field.kind === 'select' || field.kind === 'multi'
      ? field.options
      : [];
  }

  protected list(value: unknown): string[] {
    return (Array.isArray(value) ? value : []).map(String);
  }

  protected levelsOf(value: unknown): Record<string, string> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, string>)
      : {};
  }

  protected shortcutsOf(value: unknown): LabShortcut[] {
    return Array.isArray(value) ? (value as LabShortcut[]) : [];
  }

  /** Brings a setting into view, and its control into focus. */
  private reveal(id: string): void {
    const field = this.host.nativeElement.ownerDocument.getElementById(
      `setting-${id}`
    );
    field?.scrollIntoView({ block: 'center' });
    labFocusControl(field);
  }
}

/** RegExps and functions, readable in JSON. */
function readable(_key: string, value: unknown): unknown {
  if (value instanceof RegExp) {
    return String(value);
  }
  return typeof value === 'function'
    ? `ƒ ${value.name || '(anonymous)'}`
    : value;
}

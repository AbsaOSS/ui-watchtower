import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal
} from '@angular/core';
import {
  CpsButtonComponent,
  CpsInputComponent,
  CpsSwitchComponent
} from 'cps-ui-kit';

/** A shortcut as `inspector.shortcuts` has it. */
export interface LabShortcut {
  code: string;
  after?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
}

const USER_AGENT = globalThis.navigator?.userAgent ?? '';
const APPLE = /Mac OS X/.test(USER_AGENT);

/** The keys held for a shortcut, named as on this computer's keyboard. */
const MODIFIERS = [
  { key: 'ctrl', label: APPLE ? 'Control' : 'Ctrl' },
  { key: 'alt', label: APPLE ? 'Option' : 'Alt' },
  { key: 'shift', label: 'Shift' },
  {
    key: 'meta',
    label: APPLE ? 'Command' : /Windows/.test(USER_AGENT) ? 'Windows' : 'Super'
  }
] as const;

type LabModifier = (typeof MODIFIERS)[number]['key'];

/**
 * A shortcut as people read it: `Shift+E+I`, `F9`, `Ctrl+Alt+D` — on a Mac,
 * `Control+Option+D`.
 */
export function labDescribeShortcut(shortcut: LabShortcut): string {
  const key = (code: string | undefined) => code?.replace(/^Digit|^Key/, '');
  return [
    ...MODIFIERS.filter((held) => shortcut[held.key]).map((held) => held.label),
    key(shortcut.after),
    key(shortcut.code)
  ]
    .filter(Boolean)
    .join('+');
}

/**
 * A key as typed, as the `KeyboardEvent.code` the library compares it with:
 * `KeyH` for `h`, `Digit8` for `8`, `F9` for `f9`.
 */
function codeOf(typed: string): string {
  return typed
    .trim()
    .replace(/^[a-z]/, (letter) => letter.toUpperCase())
    .replace(/^[A-Z]$/, 'Key$&')
    .replace(/^\d$/, 'Digit$&');
}

/** Why what is typed can't be a key: no code has a `+` or a space in it. */
function problemOf(typed: string): string {
  return /\W/.test(typed.trim())
    ? 'One key only: set the held ones below.'
    : '';
}

/** Whether both are pressed the same way. */
function same(one: LabShortcut, other: LabShortcut): boolean {
  return (
    one.code === other.code &&
    (one.after ?? '') === (other.after ?? '') &&
    MODIFIERS.every(({ key }) => !!one[key] === !!other[key])
  );
}

/**
 * The keys that open the Event Inspector: the ones set, each with a way to
 * remove it, and a way to add one. None at all is no shortcut.
 */
@Component({
  selector: 'lab-shortcuts',
  imports: [CpsButtonComponent, CpsInputComponent, CpsSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lab-rows" role="group" aria-label="Shortcuts">
      @for (shortcut of shortcuts(); track $index) {
        <div class="lab-row">
          <span class="lab-row__name">{{ describe(shortcut) }}</span>
          <cps-button
            type="outlined"
            size="small"
            icon="delete"
            label="Remove"
            [ariaLabel]="'Remove shortcut ' + describe(shortcut)"
            [disabled]="disabled()"
            (clicked)="remove($index)" />
        </div>
      } @empty {
        <p class="lab-row__none">
          No shortcut: the inspector opens from the page.
        </p>
      }
      <div class="lab-row">
        <cps-input
          label="Key (KeyboardEvent.code)"
          hint="For example H, 8, F9 or ArrowUp."
          width="16rem"
          [value]="code()"
          [error]="problem()"
          [disabled]="disabled()"
          (valueChanged)="code.set($event)" />
        <cps-input
          label="Pressed just before (optional)"
          hint="Held with the modifiers: E for Shift+E+I."
          width="16rem"
          [value]="after()"
          [error]="problemOf(after())"
          [disabled]="disabled()"
          (valueChanged)="after.set($event)" />
      </div>
      <div class="lab-row">
        @for (modifier of modifiers; track modifier) {
          <cps-switch
            [label]="modifier.label"
            [value]="held()[modifier.key]"
            [disabled]="disabled()"
            (valueChanged)="hold(modifier.key, $event)" />
        }
        <cps-button
          label="Add shortcut"
          type="outlined"
          size="small"
          [disabled]="
            disabled() || !code().trim() || !!problem() || !!problemOf(after())
          "
          (clicked)="add()" />
      </div>
    </div>
  `
})
export class LabShortcutsComponent {
  readonly shortcuts = input.required<LabShortcut[]>();
  readonly disabled = input(false);
  /** The shortcuts as the reader has changed them. */
  readonly changed = output<LabShortcut[]>();

  protected readonly describe = labDescribeShortcut;
  protected readonly problemOf = problemOf;
  protected readonly modifiers = MODIFIERS;

  protected readonly code = signal('');
  protected readonly after = signal('');
  protected readonly held = signal<Record<LabModifier, boolean>>({
    ctrl: false,
    alt: false,
    shift: false,
    meta: false
  });

  /** What the fields and switches make up so far. */
  private readonly next = computed<LabShortcut>(() => {
    const after = codeOf(this.after());
    const held = this.held();
    return {
      code: codeOf(this.code()),
      ...(after && { after }),
      ...Object.fromEntries(
        MODIFIERS.filter(({ key }) => held[key]).map(({ key }) => [key, true])
      )
    };
  });

  /** Why it can't be added as it is, said under its key. */
  protected readonly problem = computed(
    () =>
      problemOf(this.code()) ||
      (this.shortcuts().some((shortcut) => same(shortcut, this.next()))
        ? 'Already in the list.'
        : '')
  );

  protected hold(key: LabModifier, on: boolean): void {
    this.held.update((held) => ({ ...held, [key]: on }));
  }

  protected remove(index: number): void {
    this.changed.emit(this.shortcuts().filter((_, i) => i !== index));
  }

  protected add(): void {
    this.changed.emit([...this.shortcuts(), this.next()]);
    this.code.set('');
    this.after.set('');
    this.held.set({ ctrl: false, alt: false, shift: false, meta: false });
  }
}

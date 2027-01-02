import {
  DOCUMENT,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  WritableSignal
} from '@angular/core';

const PREFIX = 'watchtower-lab.';

/**
 * What someone has in hand on the lab's pages: what they typed, the results,
 * who is signed in. Kept for the tab, in its sessionStorage, so it is there
 * after another page or a reload, and a new tab starts afresh. Settings are
 * not kept here: they are in the address, and only there.
 */
@Injectable({ providedIn: 'root' })
export class LabWorkspace {
  private readonly injector = inject(Injector);
  private readonly storage = (() => {
    try {
      return inject(DOCUMENT).defaultView?.sessionStorage;
    } catch {
      // Storage blocked: remembered for this load only.
      return undefined;
    }
  })();

  private readonly kept = new Map<string, WritableSignal<unknown>>();

  constructor() {
    if (this.storage) {
      const window = inject(DOCUMENT).defaultView!;
      // As the page goes, the library ends the scenarios still running, too
      // late for an effect. Added only then, and after the capture phase, this
      // comes after the library's own listener.
      window.addEventListener(
        'pagehide',
        () =>
          window.addEventListener('pagehide', () => this.writeAll(), {
            once: true
          }),
        { capture: true }
      );
    }
  }

  /**
   * The value kept under `name`, or `initial` at first: the same signal
   * wherever it is asked for.
   */
  signal<T>(name: string, initial: T): WritableSignal<T> {
    const known = this.kept.get(name);
    if (known) {
      return known as WritableSignal<T>;
    }
    const value = signal(this.read(name, initial));
    this.kept.set(name, value as WritableSignal<unknown>);
    effect(() => this.write(name, value()), { injector: this.injector });
    return value;
  }

  private writeAll(): void {
    this.kept.forEach((value, name) => this.write(name, value()));
  }

  private read<T>(name: string, initial: T): T {
    try {
      const stored = JSON.parse(this.storage?.getItem(PREFIX + name) ?? 'null');
      // From another version of the lab, it could be of another kind.
      const fits =
        initial === null ||
        (typeof stored === typeof initial &&
          Array.isArray(stored) === Array.isArray(initial));
      return stored !== null && fits ? stored : initial;
    } catch {
      return initial;
    }
  }

  private write(name: string, value: unknown): void {
    try {
      this.storage?.setItem(PREFIX + name, JSON.stringify(value));
    } catch {
      // Full, or blocked: rather nothing than what it was before.
      this.storage?.removeItem(PREFIX + name);
    }
  }
}

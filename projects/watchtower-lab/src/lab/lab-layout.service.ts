import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { LabWorkspace } from './lab-workspace.service';

/**
 * Whether the lab's fixed header and status bar follow an Event Inspector
 * pane, through the `--uwt-inspector-inset-*` variables it publishes. Off,
 * they show what a pane covers in an app that hasn't opted in.
 */
@Injectable({ providedIn: 'root' })
export class LabLayout {
  readonly insets = inject(LabWorkspace).signal('insets', true);

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.classList.toggle('lab-insets', this.insets()));
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import { LAB_OPTIONS } from './lab-options';
import { LabRumCredentialsProvider } from './lab-rum-credentials.provider';
import { LabSettingLinkComponent } from './lab-setting-link.component';

/**
 * Why nothing the page sends gets to RUM in this run, with a link to the
 * setting for it; nothing while it does. Logs don't go that way: they have a
 * backend of their own.
 */
@Component({
  selector: 'lab-stopped',
  imports: [LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (why(); as why) {
      <p>
        {{ why.text }}
        <lab-setting-link [setting]="why.setting" />
      </p>
    }
  `
})
export class LabStoppedComponent {
  private readonly noop = inject(LAB_OPTIONS).destination === 'noop';
  private readonly startup = inject(LabRumCredentialsProvider).startup;

  protected readonly why = computed(() => {
    if (this.noop) {
      return {
        text: 'The destination is noop: nothing reaches RUM.',
        setting: 'start.destination'
      };
    }
    // How the mock broker answered this page load.
    const mode = this.startup()?.mode;
    return mode === 'null' || mode === 'invalid'
      ? { text: 'RUM is off for this page load.', setting: 'rum.mode' }
      : mode === 'fail'
        ? { text: "RUM hasn't started: its broker fails.", setting: 'rum.mode' }
        : null;
  });
}

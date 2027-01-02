import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import { LabRun } from './lab-run.service';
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
  private readonly options = inject(LabRun).options;

  protected readonly why = computed(() => {
    const { destination, rum } = this.options();
    if (destination === 'noop') {
      return {
        text: 'The destination is noop: nothing reaches RUM.',
        setting: 'start.destination'
      };
    }
    if (destination === 'custom') {
      return null;
    }
    return rum.mode === 'null' || rum.mode === 'invalid'
      ? { text: 'RUM is off in this run.', setting: 'rum.mode' }
      : rum.mode === 'fail'
        ? { text: "RUM hasn't started: its broker fails.", setting: 'rum.mode' }
        : null;
  });
}

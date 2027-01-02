import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input
} from '@angular/core';
import { LabFeature, labOff } from './lab-options';
import { LabRun } from './lab-run.service';
import { LabSettingLinkComponent } from './lab-setting-link.component';

/**
 * What is off in this run, so some buttons send nothing, each with a link to
 * the setting that turns it on; nothing while all of it is on.
 */
@Component({
  selector: 'lab-off',
  imports: [LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (off().length > 0) {
      <p>
        Off in this run: {{ names() }}.
        @for (item of off(); track item.setting) {
          @if (!$first) {
            ·
          }
          <lab-setting-link
            [setting]="item.setting"
            [label]="'Turn on ' + item.name" />
        }
      </p>
    }
  `
})
export class LabOffComponent {
  /** The features to tell of; every one, when not given. */
  readonly of = input<LabFeature[]>();

  private readonly options = inject(LabRun).options;
  protected readonly off = computed(() => labOff(this.options(), this.of()));
  protected readonly names = computed(() =>
    this.off()
      .map(({ name }) => name)
      .join(', ')
  );
}

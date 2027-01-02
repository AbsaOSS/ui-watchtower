import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import { LabAcrossAppsComponent } from '../../lab/lab-across-apps.component';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';

@Component({
  selector: 'lab-fragment-page',
  imports: [LabAcrossAppsComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page">
      <h1>Iframe</h1>
      <p>
        The embedded application in a plain iframe: its own page and its own
        JavaScript realm, with the 'broadcast' sink. It hands everything to this
        shell over
        {{ shared() ? 'the channel every tab shares' : "this tab's channel" }},
        and the shell records it once. Its events show in the Event Inspector
        marked ↪ Iframe app; signing in or out there applies here too.
        <lab-setting-link setting="start.channel" label="Change the channel" />
      </p>
      <!-- In the browser only, once the shell runs: the frame reads this
        tab's channel from it as it starts. -->
      @defer {
        <iframe
          class="lab-embed lab-fragment"
          src="/fragment-frame/"
          title="Embedded application"></iframe>
      }
      <lab-across-apps />
    </section>
  `
})
export class FragmentPage {
  private readonly options = inject(LabRun).options;
  protected readonly shared = computed(
    () => this.options().channel === 'shared'
  );
}

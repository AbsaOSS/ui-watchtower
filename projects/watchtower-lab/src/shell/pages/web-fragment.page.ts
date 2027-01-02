import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject
} from '@angular/core';
import { LabAcrossAppsComponent } from '../../lab/lab-across-apps.component';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';

@Component({
  selector: 'lab-web-fragment-page',
  imports: [LabAcrossAppsComponent, LabSettingLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <section class="lab-page">
      <h1>Web Fragment</h1>
      <p>
        The embedded application as a Web Fragment. Unlike in an iframe, its
        page is part of this page's DOM: it is drawn inside this one, in a
        shadow root, as ordinary content of the page, not as a framed document
        of its own. Its JavaScript still runs in a hidden iframe, for a clean
        context. The gateway in the lab's server routes its files. It forwards
        to this shell over
        {{ shared() ? 'the channel every tab shares' : "this tab's channel" }},
        so its events show in the Event Inspector marked ↪ Web Fragment app.
        <lab-setting-link setting="start.channel" label="Change the channel" />
      </p>
      <web-fragment class="lab-embed" fragment-id="lab-fragment"></web-fragment>
      <lab-across-apps />
    </section>
  `
})
export class WebFragmentPage {
  private readonly options = inject(LabRun).options;
  protected readonly shared = computed(
    () => this.options().channel === 'shared'
  );
}

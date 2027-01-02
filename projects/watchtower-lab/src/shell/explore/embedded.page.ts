import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  inject
} from '@angular/core';
import { UwtTelemetryObservedEvent } from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonToggleComponent, CpsButtonToggleOption } from 'cps-ui-kit';
import { LabTopicComponent } from '../../lab/lab-topic.component';
import { LabWorkspace } from '../../lab/lab-workspace.service';

const CODE = `// The same for an iframe and a Web Fragment.

// In the embedded app: hand everything to the page around it.
provideUwtTelemetrySink('broadcast', { channelName })

// In the page around it (the shell), which sends to RUM:
provideUwtTelemetryBroadcastHost(channelName)`;

/** Explore: an embedded app reporting through the shell, however it is embedded. */
@Component({
  selector: 'lab-embedded-page',
  imports: [CpsButtonToggleComponent, LabTopicComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <lab-topic
      title="Apps inside apps"
      lead="A page can be made of several apps: a shell, and apps it embeds, in an iframe or as a Web Fragment. Either way, an embedded app hands its telemetry to the shell, which sends it once, so RUM sees one session and one user."
      [workbench]="workbench"
      [match]="match"
      [features]="['scenarios', 'BI events', 'logging']"
      [code]="code">
      <div class="lab-card">
        <h2>An embedded app</h2>
        <p>
          Use its buttons: its events show here marked as coming from it. It
          signs in and out for the whole page.
        </p>
        <cps-button-toggle
          ariaLabel="How it is embedded"
          [options]="kinds"
          [equalWidths]="false"
          [value]="kind()"
          (valueChanged)="kind.set($event)" />
        @if (kind() === 'iframe') {
          <p>A page of its own, in a frame.</p>
          <!-- In the browser only, once the shell runs: the frame reads this
            tab's channel from it as it starts. -->
          @defer {
            <iframe
              class="lab-embed lab-fragment"
              src="/fragment-frame/"
              title="Embedded application"></iframe>
          }
        } @else {
          <p>Drawn as part of this page, with its code kept apart.</p>
          <!-- Without src it would load from this page's address, which the
            gateway doesn't route to it. -->
          <web-fragment
            class="lab-embed"
            fragment-id="lab-fragment"
            src="/web-fragment"></web-fragment>
        }
      </div>
    </lab-topic>
  `
})
export class EmbeddedPage {
  protected readonly code = CODE;
  protected readonly workbench = [
    { path: 'iframe', label: 'Iframe' },
    { path: 'web-fragment', label: 'Web Fragment' }
  ];

  protected readonly kinds: CpsButtonToggleOption[] = [
    { value: 'iframe', label: 'Iframe' },
    { value: 'web-fragment', label: 'Web Fragment' }
  ];

  protected readonly kind = inject(LabWorkspace).signal<
    'iframe' | 'web-fragment'
  >('embedded.kind', 'iframe');

  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.origin.forwarded;
}

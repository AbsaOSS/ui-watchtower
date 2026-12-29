import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UwtTelemetryObservedEvent } from '@absaoss-cps/ngx-ui-watchtower';
import { LabTopicComponent } from '../../lab/lab-topic.component';

const CODE = `// In the embedded app: hand everything to the page around it.
provideUwtTelemetrySink('broadcast', { channelName })

// In the page around it (the shell), which sends to RUM:
provideUwtTelemetryBroadcastHost(channelName)`;

/** Explore: an embedded app reporting through the shell. */
@Component({
  selector: 'lab-embedded-page',
  imports: [LabTopicComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Apps inside apps"
      lead="A page can be made of several apps: a shell, and apps it embeds. An embedded app hands its telemetry to the shell, which sends it once, so RUM sees one session and one user."
      [workbench]="{ path: 'iframe', label: 'Iframe' }"
      [match]="match"
      [code]="code">
      <div class="lab-card">
        <h2>An embedded app</h2>
        <p>
          Use its buttons: its events show here marked as coming from it. It
          signs in and out for the whole page.
        </p>
        <!-- In the browser only, once the shell runs: the frame reads this
          tab's channel from it as it starts. -->
        @defer {
          <iframe
            class="lab-embed lab-fragment"
            src="/fragment-frame/"
            title="Embedded application"></iframe>
        }
      </div>
    </lab-topic>
  `
})
export class EmbeddedPage {
  protected readonly code = CODE;
  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.origin.forwarded;
}

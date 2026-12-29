import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UwtTelemetryObservedEvent } from '@absaoss-cps/ngx-ui-watchtower';
import { LabSentComponent } from './lab-sent.component';

/** The library's documentation, for "Do this in your app". */
const DOCS =
  'https://github.com/AbsaOSS/ui-watchtower/blob/main/projects/ngx-ui-watchtower/README.md';

/**
 * An Explore topic's page: what it is about, its examples (projected), what
 * they sent, and how an app does the same. Links to its Workbench page for
 * everything else.
 */
@Component({
  selector: 'lab-topic',
  imports: [LabSentComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page lab-topic">
      <h1>{{ title() }}</h1>
      <p>{{ lead() }}</p>
      <p class="lab-topic__deeper">
        <a [routerLink]="'/' + workbench().path" queryParamsHandling="preserve"
          >More in the Workbench: {{ workbench().label }}</a
        >
      </p>
      <div class="lab-topic__try">
        <ng-content />
      </div>
      <lab-sent [match]="match()" />
      <div class="lab-card lab-topic__code">
        <h2>Do this in your app</h2>
        <pre class="lab-readout" tabindex="0"><code>{{ code() }}</code></pre>
        <p>
          <a [href]="docs" target="_blank" rel="noopener"
            >The library's documentation (opens in a new tab)</a
          >
        </p>
      </div>
    </section>
  `
})
export class LabTopicComponent {
  readonly title = input.required<string>();
  readonly lead = input.required<string>();
  /** The topic's page in the Workbench. */
  readonly workbench = input.required<{ path: string; label: string }>();
  /** Which events "What was sent" shows. */
  readonly match =
    input.required<(event: UwtTelemetryObservedEvent) => boolean>();

  /** The code an app writes for the same. */
  readonly code = input.required<string>();

  protected readonly docs = DOCS;
}

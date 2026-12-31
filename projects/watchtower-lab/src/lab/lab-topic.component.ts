import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UwtTelemetryObservedEvent } from '@absaoss-cps/ngx-ui-watchtower';
import { LabFeature } from './lab-options';
import { LabSentComponent } from './lab-sent.component';

/** The library's documentation, for "Do this in your app". */
const DOCS =
  'https://github.com/AbsaOSS/ui-watchtower/blob/main/projects/ngx-ui-watchtower/README.md';

/** A Workbench page, as a topic links to it. */
interface WorkbenchPage {
  path: string;
  label: string;
}

/**
 * An Explore topic's page: what it is about, its examples (projected), what
 * they sent, and how an app does the same. Links to its Workbench page,
 * or pages, for everything else.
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
        More in the Workbench:
        @for (page of workbenchPages(); track page.path) {
          @if (!$first) {
            ·
          }
          <a [routerLink]="'/' + page.path" queryParamsHandling="preserve">{{
            page.label
          }}</a>
        }
      </p>
      <div class="lab-topic__try">
        <ng-content />
      </div>
      <lab-sent [match]="match()" [features]="features()" />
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
  /** The topic's page in the Workbench, or pages. */
  readonly workbench = input.required<WorkbenchPage | WorkbenchPage[]>();
  protected readonly workbenchPages = computed(() => [this.workbench()].flat());
  /** Which events "What was sent" shows. */
  readonly match =
    input.required<(event: UwtTelemetryObservedEvent) => boolean>();

  /** The features its examples use, to say when one is off. */
  readonly features = input.required<LabFeature[]>();

  /** The code an app writes for the same. */
  readonly code = input.required<string>();

  protected readonly docs = DOCS;
}

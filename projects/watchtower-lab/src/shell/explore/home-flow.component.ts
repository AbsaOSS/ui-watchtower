import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Whose line, how high it starts and ends, of 312, and where it bends, of 72. */
type FlowLine = [
  kind: 'scenario' | 'bi' | 'log' | 'other',
  from: number,
  to: number,
  bend?: number
];

/**
 * Where each kind of telemetry goes, on Explore's start page: from the app,
 * through the library, to its destination, and on to the dashboards. The
 * lines only repeat what the steps say, so they are drawn for the eye alone.
 */
@Component({
  selector: 'lab-home-flow',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #between let-lines>
      <svg
        class="lab-flow__lines"
        viewBox="0 0 72 312"
        preserveAspectRatio="none"
        aria-hidden="true">
        @for (line of lines; track line.kind) {
          <path [class]="'lab-flow--' + line.kind" [attr.d]="line.path" />
          <path
            [class]="'lab-flow__end lab-flow--' + line.kind"
            [attr.d]="line.end" />
        }
      </svg>
    </ng-template>

    <ol class="lab-flow" aria-label="Where telemetry goes">
      <li class="lab-flow__step">
        <span class="lab-flow__title">
          <strong>Your app</strong> uses any of
        </span>
        <ul class="lab-flow__cards">
          <li class="lab-flow__card">
            <strong class="lab-flow__kind lab-flow--scenario">Scenarios</strong>
            <span>A task, from start to end</span>
          </li>
          <li class="lab-flow__card">
            <strong class="lab-flow__kind lab-flow--bi">BI events</strong>
            <span>A click or a choice</span>
          </li>
          <li class="lab-flow__card">
            <strong class="lab-flow__kind lab-flow--log">Logs</strong>
            <span>A note, a warning or an error</span>
          </li>
        </ul>
      </li>
      <li class="lab-flow__step">
        <strong class="lab-flow__title">ui-watchtower</strong>
        <ng-container
          [ngTemplateOutlet]="between"
          [ngTemplateOutletContext]="intoLibrary" />
        <ul class="lab-flow__cards lab-flow__library">
          <li>Times each task</li>
          <li>Adds the session and user ids</li>
          <li>Hides sensitive values</li>
        </ul>
      </li>
      <li class="lab-flow__step">
        <strong class="lab-flow__title">Destinations</strong>
        <ng-container
          [ngTemplateOutlet]="between"
          [ngTemplateOutletContext]="toDestinations" />
        <ul class="lab-flow__cards">
          <li class="lab-flow__card">
            <span class="lab-flow__kinds">
              <span class="lab-flow__kind lab-flow--scenario">Scenarios</span>
              <span class="lab-flow__kind lab-flow--bi">BI events</span>
            </span>
            <strong>AWS CloudWatch RUM</strong>
            <span>With the page views and errors it collects itself</span>
          </li>
          <li class="lab-flow__card lab-flow__card--other">
            <strong>Or another destination</strong>
            <span>
              You write it once. Your scenarios and BI events stay the same.
            </span>
          </li>
          <li class="lab-flow__card">
            <span class="lab-flow__kind lab-flow--log">Logs</span>
            <strong>Your own log backend</strong>
            <span>Every line, kept as long as you decide</span>
          </li>
        </ul>
      </li>
      <li class="lab-flow__step">
        <strong class="lab-flow__title">Your dashboards</strong>
        <ng-container
          [ngTemplateOutlet]="between"
          [ngTemplateOutletContext]="toDashboards" />
        <div class="lab-flow__cards">
          <div class="lab-flow__card lab-flow__card--dashboards">
            <!-- A task over time, with its clicks and its logs. -->
            <svg viewBox="0 0 120 64" aria-hidden="true">
              <path class="lab-flow--scenario" d="M6 10H114" />
              <path class="lab-flow--bi" d="M30 32H38M78 32H86" />
              <path class="lab-flow--log" d="M14 54H30M50 54H58M92 54H108" />
            </svg>
            <span>
              Each kind works alone. Together, the same ids join a task with its
              clicks and logs.
            </span>
          </div>
        </div>
      </li>
    </ol>
  `
})
export class ExploreHomeFlow {
  // Each card is 96 of the 312 high, with 12 between them: their middles are
  // at 48, 156 and 264. Side by side, lines bend one after the other, to stay
  // as far apart where they are steep.
  protected readonly intoLibrary = lines(
    ['scenario', 48, 48],
    ['bi', 156, 156],
    ['log', 264, 264]
  );

  protected readonly toDestinations = lines(
    ['scenario', 84, 39, 24],
    ['bi', 102, 57, 40],
    ['other', 120, 156],
    ['log', 264, 264]
  );

  protected readonly toDashboards = lines(
    ['scenario', 39, 120, 42],
    ['bi', 57, 138, 24],
    ['other', 156, 156],
    ['log', 264, 174]
  );
}

/** The lines between two steps, each with its arrowhead. */
function lines(...all: FlowLine[]) {
  return {
    $implicit: all.map(([kind, from, to, bend = 32]) => ({
      kind,
      path: `M0 ${from}C${bend} ${from} ${bend} ${to} 62 ${to}`,
      end: `M62 ${to - 6}L70 ${to}L62 ${to + 6}z`
    }))
  };
}

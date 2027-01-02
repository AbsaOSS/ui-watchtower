import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject
} from '@angular/core';
import {
  UwtBITelemetryService,
  UwtLoggerService,
  UwtScenarioTelemetryService,
  UwtTelemetryMonitor,
  UwtTelemetryPublishInput
} from '@absaoss-cps/ngx-ui-watchtower';
import { UwtInspectorDock } from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import {
  CpsButtonComponent,
  CpsButtonToggleComponent,
  CpsSwitchComponent
} from 'cps-ui-kit';
import { LabLayout } from '../../lab/lab-layout.service';
import { LabRun } from '../../lab/lab-run.service';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';
import { labDescribeShortcut } from '../../lab/lab-shortcuts.component';

const DOCKS: { value: UwtInspectorDock; label: string }[] = [
  { value: 'dialog', label: 'Dialog' },
  { value: 'window', label: 'Separate window' },
  { value: 'left', label: 'Left pane' },
  { value: 'right', label: 'Right pane' },
  { value: 'bottom', label: 'Bottom pane' }
];

@Component({
  selector: 'lab-inspector-page',
  imports: [
    CpsButtonComponent,
    CpsButtonToggleComponent,
    CpsSwitchComponent,
    LabSettingLinkComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page">
      <h1>Event Inspector</h1>
      <p>
        Shows, live, what this app hands to its telemetry destinations, with
        events to try it on below.
      </p>
      @if (off()) {
        <p>
          It is turned off in this run, so it can't be opened.
          <lab-setting-link setting="start.inspector" label="Turn on" />
        </p>
      } @else if (shortcuts()) {
        <p>
          Shortcut: {{ shortcuts() }}.
          <lab-setting-link setting="inspector.shortcuts" />
        </p>
      } @else {
        <p>
          No keyboard shortcut: open it from here, or from the header.
          <lab-setting-link setting="inspector.shortcuts" label="Add one" />
        </p>
      }

      <div class="lab-card">
        <h2>Where it opens</h2>
        <!-- Pressed: where it is now. Buttons rather than radios, so
          arrowing along them doesn't move it at every step. -->
        <div class="lab-actions">
          <cps-button-toggle
            ariaLabel="Where it opens"
            [options]="docks"
            [radioNavigation]="false"
            [equalWidths]="false"
            [disabled]="off()"
            [value]="inspector().dock()"
            (valueChanged)="inspector().setDock($event)" />
          <cps-button
            class="lab-apart"
            label="Close"
            type="outlined"
            [disabled]="!inspector().isOpen()"
            (clicked)="inspector().close()" />
        </div>
        <cps-switch
          label="Keep the fixed header and status bar beside a pane (--uwt-inspector-inset-*)"
          [value]="layout.insets()"
          (valueChanged)="layout.insets.set($event)" />
      </div>

      <div class="lab-card">
        <h2>Events</h2>
        <div class="lab-actions">
          <cps-button label="One of each kind" (clicked)="eachKind()" />
          <cps-button
            label="A burst of 600 BI events"
            type="outlined"
            (clicked)="burst()" />
        </div>
        <p>
          Open, the inspector keeps the latest
          {{ config().maxEventsPerSection }} events of each kind.
          <lab-setting-link setting="inspector.maxEventsPerSection" />
        </p>
      </div>

      <div class="lab-card">
        <h2>Synthetic events</h2>
        <p>
          Published straight to the telemetry monitor, so only the Event
          Inspector sees them — shapes the library's own services never produce.
        </p>
        <div class="lab-actions">
          <cps-button label="A 300,000-character payload" (clicked)="huge()" />
          <cps-button label="Odd shapes" type="outlined" (clicked)="odd()" />
          <cps-button
            label="An unknown event type"
            type="outlined"
            (clicked)="unknown()" />
        </div>
        <p>
          The inspector shows only the start of a payload longer than
          {{ config().maxPayloadCharsInView.toLocaleString('en-US') }}
          characters.
          <lab-setting-link setting="inspector.maxPayloadCharsInView" />
        </p>
      </div>
    </section>
  `
})
export class InspectorPage {
  private readonly run = inject(LabRun);
  protected readonly inspector = this.run.inspector;
  protected readonly layout = inject(LabLayout);
  protected readonly off = computed(
    () => this.run.options().inspector === 'off'
  );

  protected readonly config = computed(() => this.run.config().inspector);
  protected readonly docks = DOCKS;
  /** Those in effect, whichever setting they come from; empty for none. */
  protected readonly shortcuts = computed(() =>
    this.config().shortcuts.map(labDescribeShortcut).join(' or ')
  );

  private readonly bi = inject(UwtBITelemetryService);
  private readonly scenarios = inject(UwtScenarioTelemetryService);
  private readonly logger = inject(UwtLoggerService).getLogger('lab');
  private readonly monitor = inject(UwtTelemetryMonitor);

  protected eachKind(): void {
    this.bi.track('lab_button_clicked', {
      button: 'each-kind',
      at: Date.now()
    });
    const scenario = this.scenarios.start({ name: 'lab-happy-path' });
    scenario.step('fetch');
    scenario.complete();
    this.logger.warn('A warning, from the Event Inspector page');
    this.logger.error('An error, mirrored to RUM', {
      error: new Error('Lab error')
    });
  }

  protected burst(): void {
    for (let n = 0; n < 600; n++) {
      this.bi.track('lab_burst', { n });
    }
  }

  protected huge(): void {
    this.publish({
      kind: 'bi',
      eventType: 'com.uwt.bi',
      payload: { eventName: 'lab_huge_payload', blob: 'x'.repeat(300_000) }
    });
  }

  protected odd(): void {
    this.publish({
      kind: 'bi',
      eventType: 'com.uwt.bi',
      payload: {
        eventName: 'lab_odd_shapes',
        unicode: 'Zürich · 東京 · 🚀',
        nothing: null,
        nested: { deeper: { deepest: [1, [2, [3, { four: 4 }]]] } },
        list: [{ name: 'a' }, { name: 'b' }],
        empty: {}
      }
    });
  }

  protected unknown(): void {
    this.publish({
      kind: 'unknown',
      eventType: 'com.example.custom',
      payload: { what: 'an event type the library does not emit' }
    });
  }

  private publish(
    event: Pick<UwtTelemetryPublishInput, 'kind'> & {
      eventType: string;
      payload: object;
    }
  ): void {
    this.monitor.publish({
      ...event,
      destination: 'sink',
      origin: { forwarded: false }
    } as UwtTelemetryPublishInput);
  }
}

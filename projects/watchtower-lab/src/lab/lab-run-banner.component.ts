import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LAB_OPTIONS, labOff } from './lab-options';
import { LabWire } from './lab-wire.service';

/**
 * Explore has no run chips: when this run, or the mock broker's next
 * answer, isn't the lab's default — set in the Workbench, or by a shared
 * link — this says so once, with a way back to the defaults.
 */
@Component({
  selector: 'lab-run-banner',
  imports: [CpsButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (differences().length > 0) {
      <div class="lab-run-banner" role="note" aria-label="This run's settings">
        <p>
          This run doesn't use the lab's defaults:
          {{ differences().join(', ') }}.
        </p>
        <div class="lab-actions">
          <cps-button
            label="Reset to defaults"
            type="outlined"
            size="small"
            (clicked)="reset()" />
          <a routerLink="/settings" queryParamsHandling="preserve"
            >See them in Settings</a
          >
        </div>
      </div>
    }
  `
})
export class LabRunBannerComponent {
  private readonly options = inject(LAB_OPTIONS);
  private readonly wire = inject(LabWire);
  private readonly location = inject(DOCUMENT).location;

  protected readonly differences = computed(() => {
    const options = this.options;
    const off = labOff(options);
    // Those named as off aside.
    const settings = Object.values(options.config).reduce(
      (count: number, section) => count + Object.keys(section ?? {}).length,
      options.telemetry ? -off.length : 0
    );
    const found = [
      options.destination !== 'rum' && `destination: ${options.destination}`,
      ...off.map(({ name }) => `${name} off`),
      options.channel === 'shared' && 'a shared channel',
      options.inspector === 'off' && 'Event Inspector off',
      options.inspector === 'noshortcut' &&
        'Event Inspector without its shortcut',
      settings === 1 && '1 library setting changed',
      settings > 1 && `${settings} library settings changed`
    ];
    if (this.wire.polled()) {
      found.push(
        this.wire.brokerMode() !== 'ok' &&
          `RUM broker: ${this.wire.brokerMode()}`,
        this.wire.telemetries() !== null && "RUM's telemetries changed",
        Object.keys(this.wire.brokerConfig()).length > 0 &&
          'app monitor changed'
      );
    }
    return found.filter((difference) => typeof difference === 'string');
  });

  protected async reset(): Promise<void> {
    await this.wire.setBrokerMode('ok');
    await this.wire.setTelemetries(null);
    await this.wire.setBrokerConfig({});
    this.location.assign(this.location.pathname);
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CpsTooltipDirective } from 'cps-ui-kit';
import { LabModifiedSettings } from './lab-modified-settings.service';

/** As many as the tooltip names, and as much of each value as it shows. */
const NAMED = 8;
const VALUE_LENGTH = 40;

/**
 * In the header of every page, while this run has settings other than the
 * lab's defaults: how many, and which on hover or focus. Leads to Settings'
 * list of them, each to reset.
 */
@Component({
  selector: 'lab-changed-settings',
  imports: [CpsTooltipDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (settings().length; as count) {
      <a
        class="lab-changed"
        routerLink="/settings"
        fragment="modified"
        data-setting="modified"
        queryParamsHandling="preserve"
        [cpsTooltip]="named()"
        tooltipOpenDelay="0"
        tooltipPosition="bottom"
        tooltipContentClass="cps-tooltip-content lab-changed__named"
        (click)="tooltip()?.onMouseLeave()">
        <span
          >Changed<span class="lab-changed__what"> settings</span>:
          {{ count }}</span
        >
      </a>
    }
  `
})
export class LabChangedSettingsComponent {
  protected readonly settings = inject(LabModifiedSettings).list;

  /**
   * Put away once the link is followed: under a pointer that stays, it would
   * cover Settings, and take the Escape that closes it.
   */
  protected readonly tooltip = viewChild(CpsTooltipDirective);

  /** One a line. The tooltip takes HTML, and the values may be anyone's text. */
  protected readonly named = computed(() => {
    const settings = this.settings();
    const lines = settings
      .slice(0, NAMED)
      .map(({ label, to }) =>
        escape(
          `${label}: ${to.length > VALUE_LENGTH ? `${to.slice(0, VALUE_LENGTH)}…` : to}`
        )
      );
    if (settings.length > NAMED) {
      lines.push(`and ${settings.length - NAMED} more`);
    }
    return lines.join('\n');
  });
}

function escape(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

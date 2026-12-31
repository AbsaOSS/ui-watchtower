import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  UWT_REDACT_CONFIG,
  UwtBITelemetryService,
  UwtLoggerService,
  UwtTelemetryObservedEvent,
  uwtScrubString
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent, CpsTextareaComponent } from 'cps-ui-kit';
import { LAB_OPTIONS, labWithSetting } from '../../lab/lab-options';
import { LabSettingLinkComponent } from '../../lab/lab-setting-link.component';
import { LabTopicComponent } from '../../lab/lab-topic.component';
import { LabTrySettingComponent } from '../../lab/lab-try-setting.component';

/** A customer's profile, as a form might hold it. */
const PROFILE = {
  customerName: 'Anna Smith',
  email: 'anna.smith@example.com',
  card: '4111 1111 1111 1111',
  phone: '+27 82 555 0123',
  password: 'hunter2'
};

const CODE = `provideUwtTelemetry(
  identity,
  withRedaction({
    // Values that look like these are replaced, whatever their key.
    scanValuePatterns: ['email', 'creditCard', 'phone'],
    // Keys whose values are always replaced: passwords and tokens already are.
    extraKeyPatterns: [/^customerName$/i]
  })
);`;

/** The profile's values known by how they look, in plain words. */
const LOOKS = [
  { shape: 'email', name: 'emails' },
  { shape: 'creditCard', name: 'card numbers' },
  { shape: 'phone', name: 'phone numbers' }
] as const;

/** What the library removes, with the shapes it looks for in this run. */
function leadFor(scanned: readonly string[]): string {
  const names = (looks: readonly { name: string }[]) =>
    new Intl.ListFormat('en-GB').format(looks.map(({ name }) => name));
  const found = LOOKS.filter(({ shape }) => scanned.includes(shape));
  const left = LOOKS.filter(({ shape }) => !scanned.includes(shape));
  const byLook =
    left.length === 0 ? 'emails and card or phone numbers' : names(found);
  return (
    'The library removes personal data before anything leaves the browser: passwords and tokens by their key' +
    (byLook ? `, ${byLook} by how they look.` : '.') +
    (left.length > 0
      ? ` In this run it leaves ${names(left)} as they are.`
      : '')
  );
}

/** Explore: redaction, shown on a form's values. */
@Component({
  selector: 'lab-personal-data-page',
  imports: [
    CpsButtonComponent,
    CpsTextareaComponent,
    LabSettingLinkComponent,
    LabTopicComponent,
    LabTrySettingComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Personal data"
      [lead]="lead"
      [workbench]="{ path: 'privacy', label: 'Privacy' }"
      [match]="match"
      [features]="['BI events', 'logging']"
      [code]="code">
      <div class="lab-card">
        <h2>A saved profile</h2>
        <dl class="lab-profile">
          @for (entry of profile; track entry[0]) {
            <div>
              <dt>{{ entry[0] }}</dt>
              <dd>{{ entry[1] }}</dd>
            </div>
          }
        </dl>
        <div class="lab-actions">
          <cps-button label="Save the profile" (clicked)="save()" />
        </div>
        <p>
          It is sent as a feature-usage event with these details, and as a log
          line that mentions the email. A name looks like any other text, so the
          library can't spot it: leave it out, or list its key, as the code
          below does.
          <lab-setting-link
            setting="redaction.extraKeyPatterns"
            label="Add a key" />
        </p>
      </div>
      <div class="lab-card">
        <h2>Try your own text</h2>
        <!-- cps-textarea can't be hydrated: it's rendered afresh. -->
        <cps-textarea
          ngSkipHydration
          label="Text"
          width="100%"
          [rows]="3"
          [value]="text()"
          (valueChanged)="text.set($event)" />
        <p>As the library would send it:</p>
        <pre class="lab-readout lab-scrubbed" tabindex="0">{{
          scrubbed()
        }}</pre>
      </div>
      <lab-try-setting
        label="Look for personal data in values"
        hint="Off, emails and card or phone numbers are sent as they are. Keys such as password are still removed."
        setting="redaction.scanValuePatterns"
        [on]="scanOn"
        [options]="withScan" />
    </lab-topic>
  `
})
export class PersonalDataPage {
  protected readonly code = CODE;
  protected readonly profile = Object.entries(PROFILE);
  protected readonly match = (event: UwtTelemetryObservedEvent) => {
    const payload = event.payload as Record<string, unknown>;
    return event.kind === 'bi'
      ? payload.eventName === 'profile_saved' ||
          payload.eventName === 'lab_privacy_checked'
      : event.kind === 'log'
        ? payload.logger === 'profile' || payload.logger === 'privacy'
        : false;
  };

  private readonly redaction = inject(UWT_REDACT_CONFIG);
  protected readonly lead = leadFor(this.redaction.scanValuePatterns);

  private readonly options = inject(LAB_OPTIONS);
  protected readonly scanOn = this.redaction.scanValuePatterns.length > 0;

  protected readonly withScan = (on: boolean) =>
    labWithSetting(
      this.options,
      'redaction',
      'scanValuePatterns',
      on ? undefined : []
    );

  protected readonly text = signal(
    `Call ${PROFILE.phone} or mail ${PROFILE.email}`
  );

  protected readonly scrubbed = computed(() =>
    uwtScrubString(this.text(), this.redaction)
  );

  private readonly bi = inject(UwtBITelemetryService);
  private readonly log = inject(UwtLoggerService).getLogger('profile');

  protected save(): void {
    this.bi.track('profile_saved', PROFILE);
    this.log.warn(`Saved the profile of ${PROFILE.email}`);
  }
}

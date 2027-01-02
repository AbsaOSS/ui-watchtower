import { inject, Injectable } from '@angular/core';
import {
  UwtRumBootstrap,
  UwtRumCredentialsProvider
} from '@absaoss-cps/ngx-ui-watchtower/rum';
import { LAB_OPTIONS } from './lab-options';
import { labSentOnServer } from './lab-server-sends';

/**
 * Options for the RUM telemetries the broker names, which its JSON can't
 * carry:
 *
 * - `http` as in the library's default.
 * - `interaction` recording every button click — it records nothing without
 *   a list of elements.
 * - `replay` leaving out the status bar and "On the wire": they show what
 *   reached the dataplane, so each replay batch would change them, and be
 *   recorded, forever.
 */
const telemetryOptions = (origin: string): Record<string, object> => ({
  http: {
    addXRayTraceIdHeader: [
      new RegExp('^' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/')
    ]
  },
  interaction: {
    enableMutationObserver: true,
    events: [{ event: 'click', cssLocator: 'button' }]
  },
  replay: { recordOptions: { blockSelector: '.lab-status, lab-wire-page' } }
});

/**
 * Asks the lab's mock broker for the app monitor config and credentials, as
 * the library's own example does: a broker that says RUM is off returns
 * `null`, and a failing broker throws — two different paths in the sink.
 * One for each start of RUM, which tells the broker how to answer it.
 */
@Injectable()
export class LabRumCredentialsProvider implements UwtRumCredentialsProvider {
  private readonly options = inject(LAB_OPTIONS);
  /** Counted, so the broker can tell startup from a refresh. */
  private calls = 0;

  async load(): Promise<UwtRumBootstrap | null> {
    const call = ++this.calls;
    if (labSentOnServer('GET /rum/init')) {
      return null;
    }
    const { rum, broker } = this.options;
    const answer = new URLSearchParams({
      call: String(call),
      mode: rum.mode,
      telemetries: JSON.stringify(rum.telemetries),
      config: JSON.stringify(broker)
    });
    const response = await fetch(`/rum/init?${answer}`);
    if (!response.ok) {
      throw new Error(`RUM bootstrap failed: ${response.status}`);
    }
    const { enabled, config, credentials } = await response.json();
    if (!enabled) {
      return null;
    }
    // Left out by the broker, the library's default applies.
    const options = telemetryOptions(location.origin);
    const telemetries = (config.telemetries as string[] | undefined)?.map(
      (name) => (options[name] ? [name, options[name]] : name)
    );
    return {
      config: telemetries ? { ...config, telemetries } : config,
      credentials
    };
  }
}

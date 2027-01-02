import { UWT_DEFAULT_BROADCAST_CHANNEL } from '@absaoss-cps/ngx-ui-watchtower';

/** The settings a composed page's apps must agree on, as DESIGN.md §10 and §13 say. */
export interface LabShared {
  /** Where the shell's own messages to the embedded application go. */
  appChannel: string;
  eventNamespace?: string;
  scenarios: { enabled?: boolean };
  bi: { enabled?: boolean };
  logging: { enabled?: boolean };
}

/** The shell's message to the embedded application: a scenario to go on with. */
export interface LabAppMessage {
  scenarioId: string;
}

declare global {
  interface Window {
    __uwtTelemetryChannel?: string;
    __labShared?: LabShared;
  }
}

/**
 * This tab's own broadcast channel, as DESIGN.md §13 recommends for a
 * composed page open in several tabs: one per page load, so each tab's
 * fragments reach their own shell.
 */
const TAB_CHANNEL = `ngx-ui-watchtower-${crypto.randomUUID()}`;

/** The app's own messages, apart from the library's: always this tab's alone. */
const APP_CHANNEL = `${TAB_CHANNEL}-app`;

/**
 * The shell's channel: this tab's own, or — `shared` — the default one every
 * tab joins, where the tabs' hosts elect one leader. Published on the window
 * for the fragments to read, before any of them starts; browser-only, so
 * this is safe under SSR.
 */
export function labChannel(shared: boolean): string {
  const channel = shared ? UWT_DEFAULT_BROADCAST_CHANNEL : TAB_CHANNEL;
  if (typeof window !== 'undefined') {
    window.__uwtTelemetryChannel = channel;
  }
  return channel;
}

/** Publishes what the fragments share with the shell, as its channel is. */
export function labShare(settings: Omit<LabShared, 'appChannel'>): void {
  if (typeof window !== 'undefined') {
    window.__labShared = { appChannel: APP_CHANNEL, ...settings };
  }
}

export function labSendToFragment(message: LabAppMessage): void {
  const channel = new BroadcastChannel(APP_CHANNEL);
  channel.postMessage(message);
  channel.close();
}

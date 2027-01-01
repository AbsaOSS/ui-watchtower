import {
  afterNextRender,
  computed,
  inject,
  Injectable,
  signal
} from '@angular/core';
import {
  UWT_DEFAULT_TELEMETRY_CONFIG,
  uwtIsDebugEnabled
} from '@absaoss-cps/ngx-ui-watchtower';
import {
  UWT_DEFAULT_INSPECTOR_CONFIG,
  UWT_DEFAULT_INSPECTOR_SHORTCUTS
} from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import {
  LAB_DEFAULTS,
  LAB_OPTIONS,
  labOptions,
  LabOptions
} from './lab-options';
import {
  LAB_DEBUG_FLAGS,
  LAB_SETTINGS_BY_ID,
  LAB_SETTINGS_SECTIONS,
  LabDebugFlag,
  LabField,
  labSettingId,
  labSettingsSection,
  LabSettingsSection
} from './lab-settings-fields';
import { labDescribeShortcut, LabShortcut } from './lab-shortcuts.component';
import {
  LabBrokerMode,
  labTelemetriesLabel,
  LabTelemetry,
  LabWire
} from './lab-wire.service';

/** How the lab starts: its options, but the overlay. */
export type LabStart = Omit<LabOptions, 'config'>;

/** One setting, and how its value differs from another: the default's, or the applied one's. */
export interface LabSettingsDifference {
  /** Where it is kept: {@link labSettingId} for a field's. */
  id: string;
  /** The section it is in. */
  section: LabSettingsSection;
  /** The setting, as people read it. */
  label: string;
  from: string;
  to: string;
}

const JSON_SECTION = labSettingsSection('json');
const BROKER_SECTION = labSettingsSection('rum-broker');
const MONITOR_SECTION = labSettingsSection('app-monitor');
const DEBUG_SECTION = labSettingsSection('debug-flags');

/** How the lab starts with no options in the address. */
export const START_DEFAULTS = startOf(labOptions(''));

/** Each overlay section's settings with no overlay: the lab's own, over the library's defaults. */
export const OVERLAY_DEFAULTS: Record<string, Record<string, unknown>> = {
  identity: {
    eventNamespace: UWT_DEFAULT_TELEMETRY_CONFIG.eventNamespace,
    ...LAB_DEFAULTS.identity
  },
  scenarios: {
    ...UWT_DEFAULT_TELEMETRY_CONFIG.scenario,
    ...LAB_DEFAULTS.scenarios
  },
  logging: { ...UWT_DEFAULT_TELEMETRY_CONFIG.logs, ...LAB_DEFAULTS.logging },
  bi: { ...UWT_DEFAULT_TELEMETRY_CONFIG.bi, ...LAB_DEFAULTS.bi },
  redaction: {
    ...UWT_DEFAULT_TELEMETRY_CONFIG.redact,
    ...LAB_DEFAULTS.redaction
  },
  inspector: {
    maxEventsPerSection: UWT_DEFAULT_INSPECTOR_CONFIG.maxEventsPerSection,
    maxPayloadCharsInView: UWT_DEFAULT_INSPECTOR_CONFIG.maxPayloadCharsInView,
    captureBeforeOpen: UWT_DEFAULT_INSPECTOR_CONFIG.captureBeforeOpen,
    shortcuts: UWT_DEFAULT_INSPECTOR_SHORTCUTS
  },
  lab: { logBatching: false }
};

/**
 * What this load runs with otherwise than the lab's defaults: how it starts,
 * the library's settings, the mock broker's answer and the debug flags. The
 * header counts these, and Settings lists them to reset.
 */
@Injectable({ providedIn: 'root' })
export class LabModifiedSettings {
  private readonly options = inject(LAB_OPTIONS);
  private readonly wire = inject(LabWire);

  /** The debug flags, off until the page is hydrated: the server can't know them. */
  readonly debug = signal<Record<LabDebugFlag, boolean>>({
    debugScenario: false,
    debugBI: false,
    debugLogger: false
  });

  /** In the order of Settings' sections. */
  readonly list = computed(() =>
    bySection([
      ...this.startModified(),
      ...this.overlayModified(),
      ...this.brokerModified(),
      ...this.debugModified()
    ])
  );

  constructor() {
    afterNextRender(() => this.readDebug());
  }

  /** As the library reads them: a list of logger names is not "on". */
  readDebug(): void {
    this.debug.set({
      debugScenario: uwtIsDebugEnabled('debugScenario'),
      debugBI: uwtIsDebugEnabled('debugBI'),
      debugLogger: uwtIsDebugEnabled('debugLogger')
    });
  }

  private startModified(): LabSettingsDifference[] {
    return startKeys()
      .filter((key) => this.options[key] !== START_DEFAULTS[key])
      .map((key) => startEntry(key, START_DEFAULTS[key], this.options[key]));
  }

  private overlayModified(): LabSettingsDifference[] {
    const entries: LabSettingsDifference[] = [];
    for (const [name, settings] of Object.entries(this.options.config)) {
      const defaults = own(OVERLAY_DEFAULTS, name);
      if (!defaults || !isObject(settings)) {
        entries.push({
          id: name,
          section: JSON_SECTION,
          label: name,
          from: show(undefined),
          to: show(settings)
        });
        continue;
      }
      for (const [key, value] of Object.entries(settings)) {
        if (!same(value, defaults[key])) {
          entries.push(overlayEntry(name, key, defaults[key], value));
        }
      }
    }
    return entries;
  }

  /** The broker's answer, as the server has it, otherwise than by default. */
  private brokerModified(): LabSettingsDifference[] {
    const entries: LabSettingsDifference[] = [];
    const mode = this.wire.brokerMode();
    if (mode !== 'ok') {
      entries.push(modeEntry('ok', mode));
    }
    const telemetries = this.wire.telemetries();
    if (telemetries !== null) {
      entries.push(telemetriesEntry(null, telemetries));
    }
    for (const [key, value] of Object.entries(this.wire.brokerConfig())) {
      const field = LAB_SETTINGS_BY_ID.get(`broker.${key}`)?.field;
      if (!field || !same(value, field.default)) {
        entries.push(brokerEntry(key, field?.default, value));
      }
    }
    return entries;
  }

  /** The debug flags that are on: off by default. */
  private debugModified(): LabSettingsDifference[] {
    const debug = this.debug();
    return LAB_DEBUG_FLAGS.filter((flag) => debug[flag]).map((flag) => ({
      id: `debug.${flag}`,
      section: DEBUG_SECTION,
      label: flag,
      from: 'off',
      to: 'on'
    }));
  }
}

export function startOf({
  destination,
  telemetry,
  channel,
  inspector
}: LabOptions): LabStart {
  return { destination, telemetry, channel, inspector };
}

export function startKeys(): (keyof LabStart)[] {
  return Object.keys(START_DEFAULTS) as (keyof LabStart)[];
}

export function startEntry(
  key: keyof LabStart,
  from: unknown,
  to: unknown
): LabSettingsDifference {
  const { field, section } = LAB_SETTINGS_BY_ID.get(`start.${key}`)!;
  return {
    id: labSettingId(field),
    section,
    label: field.label,
    from: show(from, field),
    to: show(to, field)
  };
}

export function overlayEntry(
  name: string,
  key: string,
  from: unknown,
  to: unknown
): LabSettingsDifference {
  const found = LAB_SETTINGS_BY_ID.get(`${name}.${key}`);
  return {
    id: `${name}.${key}`,
    section: found?.section ?? JSON_SECTION,
    label: found?.field.label ?? `${name}.${key}`,
    from: show(from, found?.field),
    to: show(to, found?.field)
  };
}

export function modeEntry(
  from: LabBrokerMode,
  to: LabBrokerMode
): LabSettingsDifference {
  return {
    id: 'rum.mode',
    section: BROKER_SECTION,
    label: 'Answer /rum/init with',
    from,
    to
  };
}

export function telemetriesEntry(
  from: readonly LabTelemetry[] | null,
  to: readonly LabTelemetry[] | null
): LabSettingsDifference {
  const text = (telemetries: readonly LabTelemetry[] | null) =>
    telemetries === null
      ? "the library's default"
      : labTelemetriesLabel(telemetries);
  return {
    id: 'rum.telemetries',
    section: BROKER_SECTION,
    label: 'Telemetries',
    from: text(from),
    to: text(to)
  };
}

export function brokerEntry(
  key: string,
  from: unknown,
  to: unknown
): LabSettingsDifference {
  const field = LAB_SETTINGS_BY_ID.get(`broker.${key}`)?.field;
  return {
    id: `broker.${key}`,
    section: MONITOR_SECTION,
    label: field?.label ?? key,
    from: show(from, field),
    to: show(to, field)
  };
}

/** In the order of the sections, and of the settings within each. */
export function bySection<T extends LabSettingsDifference>(entries: T[]): T[] {
  return entries.sort(
    (a, b) =>
      LAB_SETTINGS_SECTIONS.indexOf(a.section) -
      LAB_SETTINGS_SECTIONS.indexOf(b.section)
  );
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** An object's own property: what every object inherits, `toString`, is none. */
export function own<T>(object: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(object, key) ? object[key] : undefined;
}

/**
 * Whether two settings are the same, as the JSON would have them: a pattern
 * as its source, a transform as its name, an object's keys in any order.
 */
export function same(a: unknown, b: unknown): boolean {
  return comparable(a) === comparable(b);
}

function comparable(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      v instanceof RegExp
        ? v.source
        : typeof v === 'function'
          ? v.name
          : isObject(v)
            ? Object.fromEntries(
                Object.keys(v)
                  .sort()
                  .map((key) => [key, v[key]])
              )
            : v
    ) ?? 'undefined'
  );
}

/** A setting's value as the lists show it. */
export function show(value: unknown, field?: LabField): string {
  if (value === undefined) {
    return 'not set';
  }
  if (field?.kind === 'shortcuts' && Array.isArray(value)) {
    return (
      value
        .map((shortcut: LabShortcut) => labDescribeShortcut(shortcut))
        .join(', ') || 'none'
    );
  }
  if (typeof value === 'boolean') {
    return value ? 'on' : 'off';
  }
  if (value instanceof RegExp) {
    return value.source;
  }
  if (typeof value === 'function') {
    return value.name;
  }
  if (Array.isArray(value)) {
    return value.map((item) => show(item)).join(', ') || 'none';
  }
  if (isObject(value)) {
    return (
      Object.entries(value)
        .map(([key, item]) => `${key}: ${show(item)}`)
        .join(', ') || 'none'
    );
  }
  return value === '' ? 'empty' : String(value);
}

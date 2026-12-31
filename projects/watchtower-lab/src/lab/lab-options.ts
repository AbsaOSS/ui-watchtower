import { InjectionToken } from '@angular/core';
import {
  UwtBITelemetryConfig,
  UwtLogConfig,
  UwtRedactConfig,
  UwtScenarioTelemetryConfig,
  UwtTelemetryIdentity
} from '@absaoss-cps/ngx-ui-watchtower';
import { UwtEventInspectorConfig } from '@absaoss-cps/ngx-ui-watchtower/event-inspector';

/** Value transforms a {@link LabConfig} can name. */
export const LAB_VALUE_TRANSFORMS = {
  /** The lab's order ids, `A-1001`, as `A-****`. */
  'mask-order-ids': (value: string) => value.replace(/\bA-\d{4}\b/g, 'A-****')
};

/**
 * Library settings for one run, as JSON can carry them, laid over the lab's
 * own. A pattern is a `RegExp` source, a value transform one of
 * {@link LAB_VALUE_TRANSFORMS}.
 */
export interface LabConfig {
  identity?: Partial<UwtTelemetryIdentity>;
  scenarios?: Partial<UwtScenarioTelemetryConfig>;
  logging?: Partial<UwtLogConfig>;
  bi?: Partial<UwtBITelemetryConfig>;
  redaction?: Partial<
    Omit<
      UwtRedactConfig,
      'extraKeyPatterns' | 'extraValuePatterns' | 'extraValueTransforms'
    >
  > & {
    extraKeyPatterns?: string[];
    extraValuePatterns?: string[];
    extraValueTransforms?: (keyof typeof LAB_VALUE_TRANSFORMS)[];
  };
  inspector?: Pick<
    Partial<UwtEventInspectorConfig>,
    | 'maxEventsPerSection'
    | 'maxPayloadCharsInView'
    | 'shortcuts'
    | 'captureBeforeOpen'
  >;
  /** The lab's own: its log provider batches, and sends on `flush()`. */
  lab?: { logBatching?: boolean };
}

/**
 * The lab's own settings, laid over the library's defaults: a {@link LabConfig}
 * is laid over these. Settings shows them as the lab's defaults, and takes
 * no setting that has none: `enabled`, on when absent, is named for that.
 */
export const LAB_DEFAULTS = {
  identity: {
    application: 'watchtower-lab',
    environment: 'lab',
    version: '1.0.0'
  },
  logging: {
    enabled: true,
    minLevel: 'log',
    levels: { noisy: 'warn' },
    mirrorErrorsToRum: true
  },
  scenarios: { enabled: true, defaultTimeoutMs: 30_000 },
  bi: { enabled: true },
  redaction: {
    scanValuePatterns: ['email', 'creditCard', 'ssn', 'ipv4', 'phone']
  }
} satisfies {
  identity: UwtTelemetryIdentity;
  logging: Partial<UwtLogConfig>;
  scenarios: Partial<UwtScenarioTelemetryConfig>;
  bi: Partial<UwtBITelemetryConfig>;
  redaction: Partial<UwtRedactConfig>;
};

/**
 * How the lab was started, read once from the query string — the way an app
 * picks its configuration at startup:
 *
 * - `?destination=rum` (default), `noop`, or `custom`: the lab's own sink
 * - `?telemetry=off` turns telemetry off with `withTelemetryEnabled`
 * - `?channel=shared`: the shell joins the default broadcast channel, shared
 *   with every tab, rather than one of its own
 * - `?inspector=off` disables the Event Inspector; `noshortcut` drops its
 *   keyboard shortcut
 * - `?<section>.<setting>=<value>` lays a {@link LabConfig} over the lab's
 *   settings, one parameter each: `?logging.mirrorErrorsToRum=false`. A value
 *   reads as JSON, or else as text: `?logging.minLevel=warn`
 */
export interface LabOptions {
  destination: 'rum' | 'noop' | 'custom';
  telemetry: boolean;
  channel: 'tab' | 'shared';
  inspector: 'on' | 'off' | 'noshortcut';
  config: LabConfig;
}

export const LAB_OPTIONS = new InjectionToken<LabOptions>('LAB_OPTIONS');

export function labOptions(search: string): LabOptions {
  const params = new URLSearchParams(search);
  const inspector = params.get('inspector');
  const destination = params.get('destination');
  return {
    destination:
      destination === 'noop' || destination === 'custom' ? destination : 'rum',
    telemetry: params.get('telemetry') !== 'off',
    channel: params.get('channel') === 'shared' ? 'shared' : 'tab',
    inspector:
      inspector === 'off' || inspector === 'noshortcut' ? inspector : 'on',
    config: parseConfig(params)
  };
}

/** A feature that can be off on its own, as people read it. */
export type LabFeature = 'scenarios' | 'BI events' | 'logging';

/** Something off in a run, and the setting that turns it on, by its id. */
export interface LabOff {
  name: LabFeature | 'telemetry';
  setting: string;
}

/**
 * What is off in a run: all telemetry, or some features — of those in `of`,
 * when given.
 */
export function labOff(
  { telemetry, config }: LabOptions,
  of: LabFeature[] = ['scenarios', 'BI events', 'logging']
): LabOff[] {
  if (!telemetry) {
    return [{ name: 'telemetry', setting: 'start.telemetry' }];
  }
  const sections = {
    scenarios: 'scenarios',
    'BI events': 'bi',
    logging: 'logging'
  } as const;
  return of
    .filter((name) => config[sections[name]]?.enabled === false)
    .map((name) => ({ name, setting: `${sections[name]}.enabled` }));
}

/** The query string that starts the lab with `options`. */
export function labSearch(options: LabOptions): string {
  const params = new URLSearchParams();
  if (options.destination !== 'rum') {
    params.set('destination', options.destination);
  }
  if (!options.telemetry) {
    params.set('telemetry', 'off');
  }
  if (options.channel === 'shared') {
    params.set('channel', 'shared');
  }
  if (options.inspector !== 'on') {
    params.set('inspector', options.inspector);
  }
  for (const [section, settings] of Object.entries(options.config)) {
    for (const [key, value] of Object.entries(settings ?? {})) {
      // Text that would read back as something else, `0` or `true`, in JSON.
      const text =
        typeof value === 'string' && fromQuery(value) === value
          ? value
          : JSON.stringify(value);
      params.set(`${section}.${key}`, text);
    }
  }
  const search = params.toString();
  return search ? `?${search}` : '';
}

/**
 * `options` with one library setting set in its settings overlay, or taken
 * out of it with `undefined`, so the lab's own default applies again.
 */
export function labWithSetting(
  options: LabOptions,
  section: 'scenarios' | 'logging' | 'bi' | 'redaction',
  key: string,
  value: unknown
): LabOptions {
  const settings: Record<string, unknown> = { ...options.config[section] };
  if (value === undefined) {
    delete settings[key];
  } else {
    settings[key] = value;
  }
  const config: LabConfig = { ...options.config, [section]: settings };
  if (Object.keys(settings).length === 0) {
    delete config[section];
  }
  return { ...options, config };
}

/**
 * The overlay's redaction settings as the library takes them. A pattern
 * that isn't a `RegExp` source, or a transform the lab doesn't know, is left
 * out with a warning, rather than stop the lab from starting.
 */
export function labRedaction(
  redaction: LabConfig['redaction'] = {}
): Partial<UwtRedactConfig> {
  const {
    extraKeyPatterns,
    extraValuePatterns,
    extraValueTransforms,
    ...rest
  } = redaction;
  const transforms = list(extraValueTransforms, 'extraValueTransforms');
  return {
    ...rest,
    ...(extraKeyPatterns && {
      extraKeyPatterns: patterns(extraKeyPatterns, 'extraKeyPatterns', 'i')
    }),
    ...(extraValuePatterns && {
      extraValuePatterns: patterns(extraValuePatterns, 'extraValuePatterns')
    }),
    ...(transforms && {
      extraValueTransforms: transforms.flatMap((name) => {
        const transform =
          LAB_VALUE_TRANSFORMS[name as keyof typeof LAB_VALUE_TRANSFORMS];
        if (!transform) {
          console.warn(
            `[lab] redaction.extraValueTransforms has no "${name}".`
          );
        }
        return transform ? [transform] : [];
      })
    })
  };
}

function patterns(sources: unknown, field: string, flags?: string): RegExp[] {
  return (list(sources, field) ?? []).flatMap((source) => {
    try {
      return [new RegExp(String(source), flags)];
    } catch {
      console.warn(`[lab] redaction.${field}: "${source}" isn't a RegExp.`);
      return [];
    }
  });
}

function list(value: unknown, field: string): unknown[] | undefined {
  if (value === undefined || Array.isArray(value)) {
    return value;
  }
  console.warn(`[lab] redaction.${field} isn't a list; left out.`);
  return undefined;
}

/**
 * The overlay from its `section.setting` parameters. Built with
 * `Object.fromEntries`, as `JSON.parse` would, so `__proto__` stays a name
 * the settings check refuses.
 */
function parseConfig(params: URLSearchParams): LabConfig {
  const sections = new Map<string, [string, unknown][]>();
  params.forEach((text, name) => {
    const dot = name.indexOf('.');
    if (dot > 0) {
      const section = name.slice(0, dot);
      sections.set(section, [
        ...(sections.get(section) ?? []),
        [name.slice(dot + 1), fromQuery(text)]
      ]);
    }
  });
  return Object.fromEntries(
    [...sections].map(([section, settings]) => [
      section,
      Object.fromEntries(settings)
    ])
  );
}

/** Text as a value: JSON if it reads as such, or else the text itself. */
export function fromQuery(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

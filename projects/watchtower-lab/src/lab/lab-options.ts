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

/** How the mock RUM broker can answer `/rum/init`. */
export const LAB_BROKER_ANSWERS = [
  'ok',
  'null',
  'fail',
  'short-expiry',
  'flaky',
  'invalid',
  'null-on-refresh',
  'no-credentials-on-refresh'
] as const;

export type LabBrokerMode = (typeof LAB_BROKER_ANSWERS)[number];

/** RUM's own telemetries, as the mock broker names them. */
export const LAB_TELEMETRIES = [
  'errors',
  'performance',
  'interaction',
  'http',
  'replay'
] as const;

export type LabTelemetry = (typeof LAB_TELEMETRIES)[number];

/**
 * The lab's settings, all but the debug flags, as its address has them. Read
 * from it as the page loads; from then on the address follows the settings:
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
 * - `?rum.mode=fail`: how the mock broker answers `/rum/init`;
 *   `?rum.telemetries=["http"]`: the RUM telemetries it names
 * - `?broker.<setting>=<value>`: laid over the broker's app monitor config
 */
export interface LabOptions {
  destination: 'rum' | 'noop' | 'custom';
  telemetry: boolean;
  channel: 'tab' | 'shared';
  inspector: 'on' | 'off' | 'noshortcut';
  /** The mock broker's answer; `null` telemetries are the library's default. */
  rum: { mode: LabBrokerMode; telemetries: readonly LabTelemetry[] | null };
  broker: Record<string, unknown>;
  config: LabConfig;
}

/**
 * The settings a part of the library was started with or, outside of one,
 * those the page was opened with: `LabRun` has the ones in effect.
 */
export const LAB_OPTIONS = new InjectionToken<LabOptions>('LAB_OPTIONS');

export function labOptions(search: string): LabOptions {
  const params = new URLSearchParams(search);
  const inspector = params.get('inspector');
  const destination = params.get('destination');
  const mode = LAB_BROKER_ANSWERS.find((m) => m === params.get('rum.mode'));
  const telemetries = fromQuery(params.get('rum.telemetries') ?? '');
  const { broker, ...sections } = parseSections(params);
  // Kept above, or nowhere: no sections of the library's settings.
  const { rum: _rum, start: _start, debug: _debug, ...config } = sections;
  return {
    destination:
      destination === 'noop' || destination === 'custom' ? destination : 'rum',
    telemetry: params.get('telemetry') !== 'off',
    channel: params.get('channel') === 'shared' ? 'shared' : 'tab',
    inspector:
      inspector === 'off' || inspector === 'noshortcut' ? inspector : 'on',
    rum: {
      mode: mode ?? 'ok',
      telemetries: Array.isArray(telemetries)
        ? LAB_TELEMETRIES.filter((name) => telemetries.includes(name))
        : null
    },
    broker: broker ?? {},
    config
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

/** The address's parameters for `options`: none for what is as by default. */
export function labParams(options: LabOptions): Record<string, string> {
  const { destination, telemetry, channel, inspector, rum } = options;
  const params: Record<string, string> = {
    ...(destination !== 'rum' && { destination }),
    ...(!telemetry && { telemetry: 'off' }),
    ...(channel === 'shared' && { channel }),
    ...(inspector !== 'on' && { inspector }),
    ...(rum.mode !== 'ok' && { 'rum.mode': rum.mode }),
    ...(rum.telemetries && {
      'rum.telemetries': JSON.stringify(rum.telemetries)
    })
  };
  const sections = { ...options.config, broker: options.broker };
  for (const [section, settings] of Object.entries(sections)) {
    for (const [key, value] of Object.entries(settings ?? {})) {
      // Text that would read back as something else, `0` or `true`, in JSON.
      params[`${section}.${key}`] =
        typeof value === 'string' && fromQuery(value) === value
          ? value
          : JSON.stringify(value);
    }
  }
  return params;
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
 * The sections from their `section.setting` parameters. Built with
 * `Object.fromEntries`, as `JSON.parse` would, so `__proto__` stays a name
 * the settings check refuses.
 */
function parseSections(
  params: URLSearchParams
): LabConfig & Record<string, Record<string, unknown> | undefined> {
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

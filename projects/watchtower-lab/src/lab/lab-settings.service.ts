import {
  afterNextRender,
  computed,
  DOCUMENT,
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
import { LAB_DEFAULTS, LabConfig, labOptions, LabOptions } from './lab-options';
import { LabRun } from './lab-run.service';
import {
  LAB_DEBUG_FLAGS,
  LAB_SETTINGS_BY_ID,
  LAB_SETTINGS_SECTIONS,
  LabDebugFlag,
  LabField,
  labSettingsSection,
  LabSettingsSection
} from './lab-settings-fields';
import { labDescribeShortcut, LabShortcut } from './lab-shortcuts.component';

/** A setting other than the lab's default. */
export interface LabModifiedSetting {
  /** Where it is kept: `labSettingId` for a field's. */
  id: string;
  /** The section it is in. */
  section: LabSettingsSection;
  /** The setting, as people read it. */
  label: string;
  /** The lab's default, and the value it has. */
  from: string;
  to: string;
}

type Settings = Record<string, unknown>;
type DebugFlags = Record<LabDebugFlag, boolean>;

const DEFAULTS = labOptions('');

const NO_FLAGS: DebugFlags = {
  debugScenario: false,
  debugBI: false,
  debugLogger: false
};

/** The library's settings by default: the lab's own, over the library's. */
const CONFIG_DEFAULTS: Record<string, Settings> = {
  identity: {
    eventNamespace: UWT_DEFAULT_TELEMETRY_CONFIG.eventNamespace,
    ...LAB_DEFAULTS.identity
  },
  scenarios: {
    ...UWT_DEFAULT_TELEMETRY_CONFIG.scenario,
    ...LAB_DEFAULTS.scenarios
  },
  logging: {
    ...UWT_DEFAULT_TELEMETRY_CONFIG.logs,
    ...LAB_DEFAULTS.logging
  },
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
 * The lab's settings, each by its id, for every control that shows or changes
 * one. Each has one place it is kept: the debug flags in this browser, where
 * the library reads them, and all others in {@link LabRun}'s options, which
 * the address follows. A change applies at once; a setting back at its
 * default isn't kept at all.
 */
@Injectable({ providedIn: 'root' })
export class LabSettings {
  private readonly run = inject(LabRun);
  private readonly storage = (() => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage;
    } catch {
      // Storage blocked: the flags stay off.
      return undefined;
    }
  })();

  /** Off until the page is hydrated: the server can't know them. */
  private readonly debug = signal(NO_FLAGS);

  /** What Reset all took back, until the next change. */
  private readonly taken = signal<
    { options: LabOptions; debug: DebugFlags } | undefined
  >(undefined);

  readonly canUndoReset = computed(() => !!this.taken());

  /** The library's settings other than the lab's own, as JSON has them. */
  readonly config = computed(() => this.run.options().config as Settings);
  /** What is laid over the mock broker's app monitor config. */
  readonly broker = computed(() => this.run.options().broker);

  /** What each section takes, with values of the types they take. */
  readonly known: Record<string, Settings> = CONFIG_DEFAULTS;

  /** The ones other than the lab's defaults, in the order of the sections. */
  readonly modified = computed<LabModifiedSetting[]>(() => {
    const { config, broker, rum } = this.run.options();
    const debug = this.debug();
    const ids = [
      ...(['destination', 'telemetry', 'channel', 'inspector'] as const).map(
        (key) => `start.${key}`
      ),
      ...Object.entries(config).flatMap(([section, settings]) =>
        Object.hasOwn(CONFIG_DEFAULTS, section) && isObject(settings)
          ? Object.keys(settings).map((key) => `${section}.${key}`)
          : [section]
      ),
      ...Object.keys(rum).map((key) => `rum.${key}`),
      ...Object.keys(broker).map((key) => `broker.${key}`),
      ...LAB_DEBUG_FLAGS.filter((flag) => debug[flag]).map(
        (flag) => `debug.${flag}`
      )
    ];
    return ids
      .filter((id) => !same(this.get(id), this.defaultOf(id)))
      .map((id) => this.describe(id))
      .sort(
        (a, b) =>
          LAB_SETTINGS_SECTIONS.indexOf(a.section) -
          LAB_SETTINGS_SECTIONS.indexOf(b.section)
      );
  });

  /** The modified ones, by their id. */
  readonly modifiedById = computed(
    () => new Map(this.modified().map((setting) => [setting.id, setting]))
  );

  constructor() {
    afterNextRender(() => this.readDebug());
  }

  /** A setting's value: the lab's default while it has none of its own. */
  value(id: string): unknown {
    return this.get(id) ?? this.defaultOf(id);
  }

  /**
   * Sets a setting, or puts it back to the lab's default with `undefined`.
   *
   * @param typing whether someone is typing it: it applies once they pause
   */
  set(id: string, value: unknown, typing = false): void {
    this.taken.set(undefined);
    const [section, key] = split(id);
    if (section === 'debug') {
      this.setDebug(key as LabDebugFlag, !!value);
      return;
    }
    const kept = same(value, this.defaultOf(id)) ? undefined : value;
    const options = this.run.options();
    this.run.change(
      section === 'start'
        ? { ...options, [key]: value ?? this.defaultOf(id) }
        : section === 'rum'
          ? {
              ...options,
              rum: { ...options.rum, [key]: value ?? this.defaultOf(id) }
            }
          : section === 'broker'
            ? { ...options, broker: withSetting(options.broker, key, kept) }
            : { ...options, config: withConfig(options.config, id, kept) },
      typing
    );
  }

  /** Sets all of the library's settings, or the broker's, as JSON has them. */
  setAll(part: 'config' | 'broker', settings: Settings): void {
    this.taken.set(undefined);
    this.run.change({ ...this.run.options(), [part]: settings }, true);
  }

  resetAll(): void {
    this.taken.set({ options: this.run.options(), debug: this.debug() });
    this.run.change(DEFAULTS);
    this.writeDebug(NO_FLAGS);
  }

  undoReset(): void {
    const taken = this.taken();
    if (taken) {
      this.taken.set(undefined);
      this.run.change(taken.options);
      this.writeDebug(taken.debug);
    }
  }

  private setDebug(flag: LabDebugFlag, on: boolean): void {
    this.writeDebug({ ...this.debug(), [flag]: on });
  }

  /** Only those that change: the library takes a list of names too. */
  private writeDebug(flags: DebugFlags): void {
    for (const flag of LAB_DEBUG_FLAGS) {
      if (flags[flag] !== this.debug()[flag]) {
        try {
          if (flags[flag]) {
            this.storage?.setItem(flag, 'true');
          } else {
            this.storage?.removeItem(flag);
          }
        } catch {
          // Storage blocked or full: the flag stays as it was.
        }
      }
    }
    this.readDebug();
  }

  /** As the library reads them: a list of logger names is not "on". */
  private readDebug(): void {
    this.debug.set({
      debugScenario: uwtIsDebugEnabled('debugScenario'),
      debugBI: uwtIsDebugEnabled('debugBI'),
      debugLogger: uwtIsDebugEnabled('debugLogger')
    });
  }

  /** A setting's own value, `undefined` for none. */
  private get(id: string): unknown {
    const { config, broker, rum, ...start } = this.run.options();
    const [section, key] = split(id);
    const settings: Record<string, unknown> = {
      ...config,
      start,
      rum,
      broker,
      debug: this.debug()
    };
    const own = settings[section];
    return key ? (isObject(own) ? own[key] : undefined) : own;
  }

  private defaultOf(id: string): unknown {
    const [section, key] = split(id);
    switch (section) {
      case 'start':
        return DEFAULTS[key as keyof LabOptions];
      case 'rum':
        return DEFAULTS.rum[key as keyof LabOptions['rum']];
      case 'debug':
        return false;
      case 'broker':
        return LAB_SETTINGS_BY_ID.get(id)?.field.default;
      default:
        // Without its shortcut, it has none until one is set.
        return id === 'inspector.shortcuts' &&
          this.run.options().inspector === 'noshortcut'
          ? []
          : Object.hasOwn(CONFIG_DEFAULTS, section) &&
              Object.hasOwn(CONFIG_DEFAULTS[section], key)
            ? CONFIG_DEFAULTS[section][key]
            : undefined;
    }
  }

  private describe(id: string): LabModifiedSetting {
    const found = LAB_SETTINGS_BY_ID.get(id);
    const [section, key] = split(id);
    return {
      id,
      // One without a control is in the JSON.
      section:
        found?.section ??
        labSettingsSection(section === 'broker' ? 'app-monitor' : 'json'),
      label: found?.field.label ?? (section === 'broker' ? key : id),
      from: show(this.defaultOf(id), found?.field),
      to: show(this.get(id), found?.field)
    };
  }
}

/** `bi.dedupWindowMs` as its section and key; no key for a whole section. */
function split(id: string): [string, string] {
  const dot = id.indexOf('.');
  return dot < 0 ? [id, ''] : [id.slice(0, dot), id.slice(dot + 1)];
}

/** `settings` with one set, or without it for `undefined`. */
function withSetting(settings: Settings, key: string, value: unknown) {
  const { [key]: _before, ...rest } = settings;
  return value === undefined ? rest : { ...rest, [key]: value };
}

/** The same for one in a section, which goes with its last setting. */
function withConfig(config: LabConfig, id: string, value: unknown): LabConfig {
  const [section, key] = split(id);
  const settings = (config as Settings)[section];
  const next = withSetting(isObject(settings) ? settings : {}, key, value);
  return withSetting(
    config as Settings,
    section,
    key && Object.keys(next).length ? next : undefined
  );
}

function isObject(value: unknown): value is Settings {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Whether two settings are the same, as the JSON would have them: an object's
 * keys in any order.
 */
function same(a: unknown, b: unknown): boolean {
  return comparable(a) === comparable(b);
}

function comparable(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      isObject(v) ? Object.fromEntries(Object.entries(v).sort()) : v
    ) ?? 'undefined'
  );
}

/** A setting's value as the lists show it. */
function show(value: unknown, field?: LabField): string {
  if (value === undefined) {
    return 'not set';
  }
  if (field?.kind === 'telemetries') {
    return value === null
      ? "the library's default"
      : (value as string[]).join(', ') || 'none';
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

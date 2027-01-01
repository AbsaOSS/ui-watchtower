import {
  computed,
  DOCUMENT,
  inject,
  Injectable,
  linkedSignal,
  signal
} from '@angular/core';
import {
  UWT_BI_TELEMETRY_CONFIG,
  UWT_LOG_CONFIG,
  UWT_REDACT_CONFIG,
  UWT_SCENARIO_TELEMETRY_CONFIG,
  UWT_TELEMETRY_IDENTITY
} from '@absaoss-cps/ngx-ui-watchtower';
import { UWT_EVENT_INSPECTOR_CONFIG } from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import { labCheckConfig } from './lab-config-check';
import { parseJsonObject } from './lab-json';
import {
  brokerEntry,
  bySection,
  isObject,
  LabModifiedSettings,
  LabSettingsDifference,
  LabStart,
  modeEntry,
  OVERLAY_DEFAULTS,
  overlayEntry,
  own,
  same,
  show,
  START_DEFAULTS,
  startEntry,
  startKeys,
  startOf,
  telemetriesEntry
} from './lab-modified-settings.service';
import { LAB_OPTIONS, labSearch } from './lab-options';
import {
  LAB_SETTINGS_BY_ID,
  LabDebugFlag,
  LabField,
  labSettingsSection,
  LabSettingsSection
} from './lab-settings-fields';
import { LabBrokerMode, LabTelemetry, LabWire } from './lab-wire.service';

/**
 * A setting in one of Settings' lists: changed and not applied yet, from what
 * is applied, or one this load runs with otherwise than the lab's default.
 * `from` and `to` are empty where the JSON isn't an object.
 */
export interface LabSettingsEntry extends LabSettingsDifference {
  /**
   * Takes it back: a change to what is applied; a modified setting to the
   * lab's default, which then waits to be applied — a debug flag at once.
   */
  revert: () => void;
}

/** Why Apply didn't go ahead, and the section to fix it in. */
export interface LabSettingsProblem {
  section: LabSettingsSection;
  message: string;
}

/** The library's default telemetries, where an edited list starts. */
const DEFAULT_TELEMETRIES: LabTelemetry[] = ['errors', 'performance', 'http'];

const JSON_SECTION = labSettingsSection('json');
const MONITOR_SECTION = labSettingsSection('app-monitor');

/**
 * What Settings will apply, edited in any of its sections: how the lab
 * starts, the library's settings as an overlay, and the mock
 * broker's answer. They apply together, with a reload. Provided by the
 * Settings area, so it lasts while the sections change, and goes with it.
 */
@Injectable()
export class LabSettingsDraft {
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly options = inject(LAB_OPTIONS);
  private readonly wire = inject(LabWire);
  /** The overlay this load was started with. */
  private readonly applied = this.options.config as Record<string, unknown>;

  /** How the lab starts, to be: the load's own to begin with. */
  readonly start = signal<LabStart>(startOf(this.options));

  /** The settings in effect, which the controls show until changed. */
  private readonly inEffect: Record<string, Record<string, unknown>> = (() => {
    const inspector = inject(UWT_EVENT_INSPECTOR_CONFIG);
    return {
      identity: {
        ...inject(UWT_TELEMETRY_IDENTITY),
        eventNamespace: inject(UWT_TELEMETRY_IDENTITY).eventNamespace ?? ''
      },
      scenarios: { ...inject(UWT_SCENARIO_TELEMETRY_CONFIG) },
      logging: { levels: {}, ...inject(UWT_LOG_CONFIG) },
      bi: { ...inject(UWT_BI_TELEMETRY_CONFIG) },
      redaction: { ...inject(UWT_REDACT_CONFIG) },
      inspector: {
        maxEventsPerSection: inspector.maxEventsPerSection,
        maxPayloadCharsInView: inspector.maxPayloadCharsInView,
        shortcuts: inspector.shortcuts,
        captureBeforeOpen: inspector.captureBeforeOpen
      },
      lab: { logBatching: false }
    };
  })();

  /**
   * What each section takes, of the types they take: the defaults over what
   * is in effect, which an overlay in the address may have given a value of
   * the wrong type.
   */
  private readonly known: Record<string, Record<string, unknown>> =
    Object.fromEntries(
      Object.entries(this.inEffect).map(([section, values]) => [
        section,
        { ...values, ...OVERLAY_DEFAULTS[section] }
      ])
    );

  /** The overlay being edited: the one in effect, to start with. */
  readonly overlayText = signal(this.appliedText());
  readonly overlayError = signal('');
  /** The overlay as an object, or `undefined` while it isn't one. */
  readonly overlay = computed(() =>
    parseJsonObject(this.overlayText().trim() || '{}')
  );

  /** The broker's answer to be, starting from the one it gives now. */
  readonly mode = linkedSignal(() => this.wire.brokerMode());
  readonly telemetries = linkedSignal(() => this.wire.telemetries());
  readonly brokerText = linkedSignal(() =>
    JSON.stringify(this.wire.brokerConfig())
  );

  readonly brokerError = signal('');
  /** The broker's config as an object, or `undefined` while it isn't one. */
  readonly brokerObject = computed(() =>
    parseJsonObject(this.brokerText().trim() || '{}')
  );

  /** What the last Apply found wrong, until the JSON at fault is edited. */
  readonly problems = computed<LabSettingsProblem[]>(() => [
    ...(this.overlayError()
      ? [{ section: JSON_SECTION, message: this.overlayError() }]
      : []),
    ...(this.brokerError()
      ? [{ section: MONITOR_SECTION, message: this.brokerError() }]
      : [])
  ]);

  private readonly settings = inject(LabModifiedSettings);
  readonly debug = this.settings.debug.asReadonly();

  /** What applying would change, in the order of the sections. */
  readonly changes = computed(() =>
    bySection([
      ...this.startChanges(),
      ...this.overlayChanges(),
      ...this.brokerChanges()
    ])
  );

  /** What this load runs with otherwise than the lab's defaults. */
  readonly modified = computed(() =>
    this.settings.list().map((setting) => ({
      ...setting,
      revert: () => this.toDefault(setting.id)
    }))
  );

  /** The changes not applied, by their setting's id. */
  readonly changeById = computed(
    () => new Map(this.changes().map((entry) => [entry.id, entry]))
  );

  /** The modified settings, by their id. */
  readonly modifiedById = computed(
    () => new Map(this.modified().map((entry) => [entry.id, entry]))
  );

  /** What the library was given, read back from its tokens. */
  readonly effective = JSON.stringify(
    {
      identity: inject(UWT_TELEMETRY_IDENTITY),
      scenarios: inject(UWT_SCENARIO_TELEMETRY_CONFIG),
      logging: inject(UWT_LOG_CONFIG),
      bi: inject(UWT_BI_TELEMETRY_CONFIG),
      redaction: inject(UWT_REDACT_CONFIG),
      inspector: inject(UWT_EVENT_INSPECTOR_CONFIG)
    },
    readable,
    2
  );

  /**
   * A field's value as the next load will have it: as the draft has it, as
   * it is in effect where neither sets it, or the lab's default where the
   * draft takes it out.
   */
  value(field: LabField): unknown {
    switch (field.section) {
      case 'start':
        return this.start()[field.key as keyof LabStart];
      case 'rum':
        return field.key === 'mode' ? this.mode() : this.telemetries();
      case 'broker':
        return this.brokerObject()?.[field.key] ?? field.default;
      case 'debug':
        return this.debug()[field.key as LabDebugFlag];
      default: {
        const { section, key } = field;
        const drafted = settingIn(this.overlay(), section, key);
        if (drafted !== undefined) {
          return drafted;
        }
        return settingIn(this.applied, section, key) === undefined
          ? this.inEffect[section][key]
          : own(OVERLAY_DEFAULTS, section)?.[key];
      }
    }
  }

  /** Whether a field's control is off: while the JSON it writes into isn't an object. */
  disabled(field: LabField): boolean {
    switch (field.section) {
      case 'broker':
        return !this.brokerObject();
      case 'start':
      case 'rum':
      case 'debug':
        return false;
      default:
        return !this.overlay();
    }
  }

  /**
   * Writes a control's value into the draft, which shows it — but a debug
   * flag's, which applies at once.
   */
  set(field: LabField, value: unknown): void {
    switch (field.section) {
      case 'start':
        this.setStart(field.key as keyof LabStart, value);
        return;
      case 'rum':
        if (field.key === 'mode') {
          this.mode.set(value as LabBrokerMode);
        } else {
          this.telemetries.set(value as LabTelemetry[] | null);
        }
        return;
      case 'broker':
        this.putBroker(field.key, value);
        return;
      case 'debug':
        this.setDebug(field.key as LabDebugFlag, !!value);
        return;
      default:
        this.putOverlay(field.section, field.key, value);
    }
  }

  setNumber(field: LabField, value: unknown): void {
    const number = Number(value);
    if (value !== '' && Number.isFinite(number)) {
      this.set(field, number);
    }
  }

  /** A text of lines into the list it stands for: blank lines are none. */
  setLines(field: LabField, text: string): void {
    this.set(
      field,
      text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    );
  }

  editOverlay(text: string): void {
    this.overlayText.set(text);
    this.overlayError.set('');
  }

  editBroker(text: string): void {
    this.brokerText.set(text);
    this.brokerError.set('');
  }

  /** Back to the library's default, or a list to edit that starts there. */
  useDefaultTelemetries(useDefault: boolean): void {
    this.telemetries.set(useDefault ? null : DEFAULT_TELEMETRIES);
  }

  /**
   * Sets the broker, then reloads with the overlay and how the lab is to
   * start. Nothing changes while either JSON is wrong.
   */
  async apply(path = this.window.location.pathname): Promise<void> {
    const overlay = this.overlay();
    const brokerConfig = this.brokerObject();
    this.overlayError.set(
      overlay ? labCheckConfig(overlay, this.known) : 'Not a JSON object.'
    );
    this.brokerError.set(brokerConfig ? '' : 'Not a JSON object.');
    if (this.overlayError() || !overlay || !brokerConfig) {
      return;
    }
    await this.wire.setBrokerMode(this.mode());
    await this.wire.setTelemetries(this.telemetries());
    await this.wire.setBrokerConfig(brokerConfig);
    this.reload(path, overlay, this.start());
  }

  /** Every change dropped: back to what is applied. */
  discard(): void {
    this.start.set(startOf(this.options));
    this.editOverlay(this.appliedText());
    this.mode.set(this.wire.brokerMode());
    this.telemetries.set(this.wire.telemetries());
    this.editBroker(JSON.stringify(this.wire.brokerConfig()));
  }

  /**
   * Every setting back to the lab's default, as each one's Reset puts it:
   * to apply with the rest, a debug flag at once.
   */
  resetAll(): void {
    for (const setting of this.modified()) {
      setting.revert();
    }
  }

  setDebug(flag: LabDebugFlag, on: boolean): void {
    try {
      if (on) {
        this.window.localStorage.setItem(flag, 'true');
      } else {
        this.window.localStorage.removeItem(flag);
      }
    } catch {
      // Storage blocked: the flags stay as they were.
    }
    this.settings.readDebug();
  }

  private startChanges(): LabSettingsEntry[] {
    const start = this.start();
    return startKeys()
      .filter((key) => start[key] !== this.options[key])
      .map((key) => ({
        ...startEntry(key, this.options[key], start[key]),
        revert: () => this.setStart(key, this.options[key])
      }));
  }

  /**
   * The overlay's settings set otherwise than applied. One set to what it
   * already is, unset before, is no change; a section the lab doesn't take,
   * or one that isn't an object, is the JSON's to show.
   */
  private overlayChanges(): LabSettingsEntry[] {
    const draft = this.overlay();
    if (!draft) {
      return [
        notAnObject('json', JSON_SECTION, () =>
          this.editOverlay(this.appliedText())
        )
      ];
    }
    const applied = this.applied;
    const entries: LabSettingsEntry[] = [];
    for (const name of keysOf(applied, draft)) {
      const inEffect = own(this.inEffect, name);
      const before = applied[name] ?? {};
      const after = draft[name] ?? {};
      if (!inEffect || !isObject(before) || !isObject(after)) {
        if (!same(applied[name], draft[name])) {
          entries.push({
            id: name,
            section: JSON_SECTION,
            label: name,
            from: show(applied[name]),
            to: show(draft[name]),
            revert: () => this.putOverlaySection(name, applied[name])
          });
        }
        continue;
      }
      for (const key of keysOf(before, after)) {
        const was = before[key] ?? inEffect[key];
        if (
          same(before[key], after[key]) ||
          (before[key] === undefined && same(after[key], was))
        ) {
          continue;
        }
        entries.push({
          ...overlayEntry(
            name,
            key,
            was,
            after[key] ?? own(OVERLAY_DEFAULTS, name)?.[key]
          ),
          revert: () => this.putOverlay(name, key, before[key])
        });
      }
    }
    return entries;
  }

  /** The broker's answer, set otherwise than the server has it. */
  private brokerChanges(): LabSettingsEntry[] {
    const entries: LabSettingsEntry[] = [];
    const mode = this.wire.brokerMode();
    if (this.mode() !== mode) {
      entries.push({
        ...modeEntry(mode, this.mode()),
        revert: () => this.mode.set(mode)
      });
    }
    const telemetries = this.wire.telemetries();
    if (!same(this.telemetries(), telemetries)) {
      entries.push({
        ...telemetriesEntry(telemetries, this.telemetries()),
        revert: () => this.telemetries.set(telemetries)
      });
    }
    const draft = this.brokerObject();
    if (!draft) {
      return [
        ...entries,
        notAnObject('broker-json', MONITOR_SECTION, () =>
          this.editBroker(JSON.stringify(this.wire.brokerConfig()))
        )
      ];
    }
    const applied = this.wire.brokerConfig();
    for (const key of keysOf(applied, draft)) {
      const field = LAB_SETTINGS_BY_ID.get(`broker.${key}`)?.field;
      const was = applied[key] ?? field?.default;
      if (
        same(applied[key], draft[key]) ||
        (applied[key] === undefined &&
          field !== undefined &&
          same(draft[key], was))
      ) {
        continue;
      }
      entries.push({
        ...brokerEntry(key, was, draft[key] ?? field?.default),
        revert: () => this.putBroker(key, applied[key])
      });
    }
    return entries;
  }

  /** Puts a modified setting back to the lab's default, by its id. */
  private toDefault(id: string): void {
    const [section, ...rest] = id.split('.');
    const key = rest.join('.');
    if (!key) {
      // A section the lab doesn't take, or one that isn't an object.
      this.putOverlaySection(section, undefined);
      return;
    }
    switch (section) {
      case 'start':
        this.setStart(
          key as keyof LabStart,
          START_DEFAULTS[key as keyof LabStart]
        );
        return;
      case 'rum':
        if (key === 'mode') {
          this.mode.set('ok');
        } else {
          this.telemetries.set(null);
        }
        return;
      case 'broker':
        this.putBroker(key, undefined);
        return;
      case 'debug':
        this.setDebug(key as LabDebugFlag, false);
        return;
      default:
        this.putOverlay(section, key, undefined);
    }
  }

  private setStart(key: keyof LabStart, value: unknown): void {
    this.start.update((start) => ({ ...start, [key]: value }));
  }

  /**
   * Sets one of the overlay's settings in the draft; `undefined` takes it
   * out, and its section with it once empty.
   */
  private putOverlay(name: string, key: string, value: unknown): void {
    const overlay = this.overlay();
    if (!overlay) {
      return;
    }
    const current = overlay[name];
    const settings = isObject(current) ? current : {};
    const next =
      value === undefined
        ? without(settings, key)
        : { ...settings, [key]: value };
    this.putOverlaySection(name, Object.keys(next).length ? next : undefined);
  }

  /** Sets a whole section of the overlay in the draft; `undefined` takes it out. */
  private putOverlaySection(name: string, value: unknown): void {
    const overlay = this.overlay();
    if (overlay) {
      this.editOverlay(
        JSON.stringify(
          value === undefined
            ? without(overlay, name)
            : { ...overlay, [name]: value },
          null,
          2
        )
      );
    }
  }

  /** Sets one of the broker's settings in the draft; `undefined` takes it out. */
  private putBroker(key: string, value: unknown): void {
    const config = this.brokerObject();
    if (config) {
      this.editBroker(
        JSON.stringify(
          value === undefined
            ? without(config, key)
            : { ...config, [key]: value }
        )
      );
    }
  }

  private appliedText(): string {
    return JSON.stringify(this.options.config, null, 2);
  }

  /** Starts the lab again, with `config`, and as `start` says. */
  private reload(
    path: string,
    config: Record<string, unknown>,
    start: LabStart
  ): void {
    this.window.location.assign(`${path}${labSearch({ ...start, config })}`);
  }
}

function notAnObject(
  id: string,
  section: LabSettingsSection,
  revert: () => void
): LabSettingsEntry {
  return {
    id,
    section,
    label: 'Not a JSON object yet',
    from: '',
    to: '',
    revert
  };
}

/** One setting of an overlay: `undefined` where it isn't set, or the overlay isn't an object. */
function settingIn(
  overlay: Record<string, unknown> | undefined,
  section: string,
  key: string
): unknown {
  const settings = overlay?.[section];
  return isObject(settings) ? settings[key] : undefined;
}

function without(
  object: Record<string, unknown>,
  key: string
): Record<string, unknown> {
  const { [key]: _gone, ...rest } = object;
  return rest;
}

/** The keys of either object, once each. */
function keysOf(a: object, b: object): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])];
}

/** RegExps and functions, readable in JSON. */
function readable(_key: string, value: unknown): unknown {
  if (value instanceof RegExp) {
    return String(value);
  }
  return typeof value === 'function'
    ? `ƒ ${value.name || '(anonymous)'}`
    : value;
}

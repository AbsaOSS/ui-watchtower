import { isPlatformBrowser } from '@angular/common';
import {
  APP_INITIALIZER,
  computed,
  createEnvironmentInjector,
  DestroyRef,
  effect,
  EnvironmentInjector,
  EnvironmentProviders,
  inject,
  Injectable,
  InjectionToken,
  PLATFORM_ID,
  Provider,
  runInInjectionContext,
  signal,
  untracked
} from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import {
  UWT_BI_TELEMETRY_CONFIG,
  UWT_LOG_CONFIG,
  UWT_REDACT_CONFIG,
  UWT_SCENARIO_TELEMETRY_CONFIG,
  UWT_TELEMETRY_IDENTITY,
  UwtBITelemetryService,
  UwtLoggerService,
  UwtScenarioRecord,
  UwtScenarioTelemetryService,
  UwtTelemetrySink,
  uwtUuid
} from '@absaoss-cps/ngx-ui-watchtower';
import {
  UWT_EVENT_INSPECTOR_CONFIG,
  UwtEventInspectorService
} from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import { labShare } from './lab-channel';
import { LabLogApiProvider } from './lab-log-api.provider';
import { LAB_OPTIONS, labOptions, LabOptions, labParams } from './lab-options';
import { LabSink } from './lab-sink.service';

/** A part of the library that starts on its own. */
export interface LabPart {
  /** The settings it is started with: once one changes, it starts again. */
  takes: (options: LabOptions) => unknown;
  providers: (options: LabOptions) => (Provider | EnvironmentProviders)[];
}

/** The library's parts, as the shell wires them: see `shell.config.ts`. */
export const LAB_PARTS = new InjectionToken<
  Record<'destination' | 'services' | 'host' | 'inspector', LabPart>
>('LAB_PARTS');

type PartName = 'destination' | 'services' | 'host' | 'inspector';

/** A part as it was started. */
interface Started {
  id: string;
  takes: string;
  injector: EnvironmentInjector;
}

/** How long typing pauses before what is typed applies. */
const TYPING_MS = 400;

/** The most batches the RUM client holds: each `flush()` sends one. */
const MOST_BATCHES = 10;

/**
 * The lab's settings, and the library started with them.
 *
 * The library reads its settings once, as it starts. So a change starts the
 * part that takes the setting again, and nothing else: the page stays as it
 * is. What is under way goes on as it started (a scenario, an open Event
 * Inspector), and what comes next has the new settings.
 *
 * `options` is the one place the settings are kept. The address is written
 * from it, and read only as the page loads: Back and Forward change the page,
 * not the settings.
 */
@Injectable({ providedIn: 'root' })
export class LabRun {
  private readonly root = inject(EnvironmentInjector);
  private readonly parts = inject(LAB_PARTS);
  private readonly router = inject(Router);
  private readonly sink = inject(LabSink);
  private readonly logs = inject(LabLogApiProvider);
  /** What the inspector reads as it opens or exports, from the root injector. */
  private readonly inspectorConfig = inject(UWT_EVENT_INSPECTOR_CONFIG);
  private readonly identity = inject(UWT_TELEMETRY_IDENTITY);

  private readonly running = signal<Partial<Record<PartName, Started>>>({});
  /** Earlier scenario services, until the last of their scenarios ends. */
  private readonly ending = new Set<UwtScenarioTelemetryService>();
  private typing?: ReturnType<typeof setTimeout>;

  /** The settings, as every control shows them. */
  readonly options = signal(inject(LAB_OPTIONS));
  /** The ones in effect: behind, while someone is typing one. */
  private readonly applied = signal(this.options());

  /** Every scenario's record as it ends, whichever settings it started with. */
  readonly settled$ = new Subject<UwtScenarioRecord>();

  /** What the library was given, as it reads it. */
  readonly config = computed(() => {
    const services = this.part('services').injector;
    return {
      identity: services.get(UWT_TELEMETRY_IDENTITY),
      scenarios: services.get(UWT_SCENARIO_TELEMETRY_CONFIG),
      logging: services.get(UWT_LOG_CONFIG),
      bi: services.get(UWT_BI_TELEMETRY_CONFIG),
      redaction: services.get(UWT_REDACT_CONFIG),
      inspector: this.part('inspector').injector.get(UWT_EVENT_INSPECTOR_CONFIG)
    };
  });

  /** What events are handed to now, by the id of its start. */
  readonly destination = computed(() => {
    const { id, injector } = this.part('destination');
    const { destination, rum } = injector.get(LAB_OPTIONS);
    return { id, name: destination, rum: rum.mode };
  });

  readonly inspector = computed(() =>
    this.part('inspector').injector.get(UwtEventInspectorService)
  );

  constructor() {
    this.apply();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.typing);
      Object.values(this.running()).forEach(({ injector }) =>
        injector.destroy()
      );
    });
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    // Once a navigation under way is over, which this one would cancel.
    effect(() => {
      const params = labParams(this.applied());
      if (!this.router.currentNavigation() && this.router.navigated) {
        untracked(() => this.writeAddress(params));
      }
    });
    // An open one goes on as it was opened, and takes the changes once closed.
    effect(() => {
      if (!this.inspector().isOpen()) {
        untracked(() => this.startInspector());
      }
    });
  }

  /**
   * Changes the settings. They apply at once or, while someone is `typing`
   * one, after a pause: RUM would start again at every key.
   */
  change(options: LabOptions, typing = false): void {
    this.options.set(options);
    clearTimeout(this.typing);
    if (typing) {
      this.typing = setTimeout(() => this.apply(), TYPING_MS);
    } else {
      this.apply();
    }
  }

  get bi(): UwtBITelemetryService {
    return this.part('services').injector.get(UwtBITelemetryService);
  }

  get loggers(): UwtLoggerService {
    return this.part('services').injector.get(UwtLoggerService);
  }

  /** What the next scenario starts with. */
  get scenarios(): UwtScenarioTelemetryService {
    return this.part('services').injector.get(UwtScenarioTelemetryService);
  }

  /** That one, after the earlier ones with a scenario still running. */
  get allScenarios(): UwtScenarioTelemetryService[] {
    return [...this.ending, this.scenarios];
  }

  /** Starts each part whose settings have changed: all of them, at first. */
  private apply(): void {
    const options = this.options();
    this.applied.set(options);
    const { identity, scenarios, bi, logging, lab } = options.config;
    labShare({
      eventNamespace: identity?.eventNamespace,
      scenarios: { enabled: scenarios?.enabled },
      bi: { enabled: bi?.enabled },
      logging: { enabled: logging?.enabled }
    });
    this.logs.setBatching(!!lab?.logBatching);

    // Each ends the one before it first: two RUM clients would record every
    // request twice, and two hosts would both answer on one channel.
    const destination = this.start('destination', (before) => {
      const sink = before.get(UwtTelemetrySink);
      // With no session, RUM hasn't started: it could send nothing.
      if (sink.getSessionId()) {
        for (let batch = 0; batch < MOST_BATCHES; batch++) {
          sink.flush();
        }
      }
      before.destroy();
    });
    if (destination) {
      this.sink.use(destination.get(UwtTelemetrySink));
    }
    const services = this.start('services', (before) =>
      this.endOnceIdle(before)
    );
    if (services) {
      Object.assign(this.identity, services.get(UWT_TELEMETRY_IDENTITY));
      services
        .get(UwtScenarioTelemetryService)
        .settled$.subscribe((record) => this.settled$.next(record));
    }
    this.start('host', (before) => before.destroy());
    this.startInspector();
  }

  private startInspector(): void {
    const open = this.running().inspector && this.inspector().isOpen();
    if (open && this.applied().inspector !== 'off') {
      return;
    }
    const inspector = this.start('inspector', (before) => before.destroy());
    if (inspector) {
      Object.assign(
        this.inspectorConfig,
        inspector.get(UWT_EVENT_INSPECTOR_CONFIG)
      );
    }
  }

  /**
   * Starts a part, unless it runs with these settings already. `end` is given
   * the one it takes the place of, before it starts.
   *
   * @returns what it started, if it did
   */
  private start(
    name: PartName,
    end: (before: EnvironmentInjector) => void
  ): EnvironmentInjector | undefined {
    const options = this.applied();
    const { takes, providers } = this.parts[name];
    const settings = JSON.stringify(takes(options));
    const before = this.running()[name];
    if (before?.takes === settings) {
      return undefined;
    }
    if (before) {
      end(before.injector);
    }
    const injector = createEnvironmentInjector(
      [{ provide: LAB_OPTIONS, useValue: options }, ...providers(options)],
      this.root,
      `lab ${name}`
    );
    this.running.update((running) => ({
      ...running,
      [name]: { id: uwtUuid(), takes: settings, injector }
    }));
    // Angular runs these for an application, not for an injector of its own.
    const initializers = injector.get(APP_INITIALIZER, null, {
      self: true,
      optional: true
    });
    runInInjectionContext(injector, () =>
      initializers?.forEach((run) => run())
    );
    return injector;
  }

  private part(name: PartName): Started {
    return this.running()[name]!;
  }

  /** Destroyed while a scenario runs, its service would abandon it. */
  private endOnceIdle(injector: EnvironmentInjector): void {
    const scenarios = injector.get(UwtScenarioTelemetryService);
    const endIfIdle = () => {
      if (!scenarios.getActive().length && this.ending.delete(scenarios)) {
        injector.destroy();
      }
    };
    this.ending.add(scenarios);
    // Later, for everyone else to hear of the last one first.
    scenarios.settled$.subscribe(() => queueMicrotask(endIfIdle));
    endIfIdle();
  }

  /** In place of the address shown, so Back still leads to the last page. */
  private writeAddress(params: Record<string, string>): void {
    const [, search = ''] = this.router.url.split('#')[0].split('?');
    // One that says the same another way stays as it is.
    if (text(labParams(labOptions(search))) !== text(params)) {
      this.router.navigate([], {
        queryParams: params,
        preserveFragment: true,
        replaceUrl: true
      });
    }
  }
}

/** Parameters as text, to compare: their order makes no difference. */
function text(params: Record<string, string>): string {
  return JSON.stringify(Object.entries(params).sort());
}

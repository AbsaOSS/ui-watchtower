import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideZoneChangeDetection
} from '@angular/core';
import {
  provideClientHydration,
  withEventReplay
} from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';
import {
  provideRouter,
  Route,
  Routes,
  withRouterConfig
} from '@angular/router';
import {
  UWT_LOG_API_PROVIDER,
  provideUwtTelemetry,
  provideUwtTelemetryBroadcastHost,
  provideUwtTelemetryDestination,
  provideUwtTelemetrySink,
  withBIEvents,
  withLogging,
  withRedaction,
  withScenarios,
  withTelemetryEnabled
} from '@absaoss-cps/ngx-ui-watchtower';
import {
  UWT_RUM_CREDENTIALS_PROVIDER,
  provideUwtTelemetryRumSink
} from '@absaoss-cps/ngx-ui-watchtower/rum';
import { provideUwtEventInspector } from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import {
  LAB_DEFAULTS,
  LAB_OPTIONS,
  labRedaction,
  LabOptions
} from '../lab/lab-options';
import { labChannel, labShare } from '../lab/lab-channel';
import { LabCustomSink } from '../lab/lab-custom.sink';
import { LabLogApiProvider } from '../lab/lab-log-api.provider';
import { LabRumCredentialsProvider } from '../lab/lab-rum-credentials.provider';

export { LAB_OPTIONS };

/**
 * The Workbench's nav groups, in order: first the three kinds of telemetry,
 * then what they have in common.
 */
export const SHELL_GROUPS = [
  'Telemetry',
  'Common',
  'Embedded apps',
  'Tools'
] as const;

/**
 * Explore's groups, in order: the same three kinds, used feature by feature,
 * then what is set up once for the whole app.
 */
export const EXPLORE_GROUPS = ['Your features', 'Your app'] as const;

/** A lab page, in either area. */
export interface LabPage {
  path: string;
  label: string;
  /** Its label under its group's name, when that says the rest. */
  short?: string;
  /** Before its label in the nav: an id in assets/lucide.svg. */
  icon: string;
  load: NonNullable<Route['loadComponent']>;
  /** The other area's page on the same subject: where the area switch leads. */
  counterpart: string;
  /** Its section of Settings, where the gear leads; without one, the Overview. */
  settings?: string;
}

/** The Workbench: every control, page by page of the library's API. */
export const SHELL_PAGES: (LabPage & {
  group: (typeof SHELL_GROUPS)[number];
})[] = [
  {
    path: 'scenarios',
    counterpart: 'explore/feature-health',
    settings: 'scenarios',
    group: 'Telemetry',
    label: 'Scenarios',
    icon: 'route',
    load: () => import('./pages/scenarios.page').then((m) => m.ScenariosPage)
  },
  {
    path: 'bi',
    counterpart: 'explore/feature-usage',
    settings: 'bi-events',
    group: 'Telemetry',
    label: 'BI events',
    icon: 'chart-column',
    load: () => import('./pages/bi.page').then((m) => m.BIPage)
  },
  {
    path: 'logging',
    counterpart: 'explore/feature-logs',
    settings: 'logging',
    group: 'Telemetry',
    label: 'Logging',
    icon: 'scroll-text',
    load: () => import('./pages/logging.page').then((m) => m.LoggingPage)
  },
  {
    path: 'identity',
    counterpart: 'explore',
    settings: 'app-identity',
    group: 'Common',
    label: 'Identity',
    icon: 'id-card',
    load: () => import('./pages/identity.page').then((m) => m.IdentityPage)
  },
  {
    path: 'privacy',
    counterpart: 'explore/personal-data',
    settings: 'privacy',
    group: 'Common',
    label: 'Privacy',
    icon: 'shield-check',
    load: () => import('./pages/privacy.page').then((m) => m.PrivacyPage)
  },
  {
    path: 'lifecycle',
    counterpart: 'explore',
    settings: 'delivery',
    group: 'Common',
    label: 'Lifecycle',
    icon: 'hourglass',
    load: () => import('./pages/lifecycle.page').then((m) => m.LifecyclePage)
  },
  {
    path: 'iframe',
    counterpart: 'explore/apps-inside-apps',
    settings: 'delivery',
    group: 'Embedded apps',
    label: 'Iframe',
    icon: 'app-window',
    load: () => import('./pages/fragment.page').then((m) => m.FragmentPage)
  },
  {
    path: 'web-fragment',
    counterpart: 'explore/apps-inside-apps',
    settings: 'delivery',
    group: 'Embedded apps',
    label: 'Web Fragment',
    icon: 'puzzle',
    load: () =>
      import('./pages/web-fragment.page').then((m) => m.WebFragmentPage)
  },
  {
    path: 'event-inspector',
    counterpart: 'explore',
    settings: 'event-inspector',
    group: 'Tools',
    label: 'Event Inspector',
    icon: 'eye',
    load: () => import('./pages/inspector.page').then((m) => m.InspectorPage)
  },
  {
    path: 'wire',
    counterpart: 'explore/when-rum-fails',
    settings: 'rum-broker',
    group: 'Tools',
    label: 'On the wire',
    icon: 'cable',
    load: () => import('./pages/wire.page').then((m) => m.WirePage)
  }
];

/**
 * Explore: its start page, then a few topics, each answering a question
 * people ask before or while adding telemetry, in plain words. The Workbench
 * has the rest.
 */
export const EXPLORE_PAGES: (LabPage & {
  group?: (typeof EXPLORE_GROUPS)[number];
  question?: string;
})[] = [
  {
    path: 'explore',
    counterpart: 'scenarios',
    label: 'Home',
    icon: 'house',
    load: () => import('./explore/home.page').then((m) => m.ExploreHomePage)
  },
  {
    path: 'explore/feature-health',
    counterpart: 'scenarios',
    settings: 'scenarios',
    group: 'Your features',
    label: 'Feature health',
    short: 'Health',
    icon: 'heart-pulse',
    question: 'Does it work, and how fast?',
    load: () =>
      import('./explore/feature-health.page').then((m) => m.FeatureHealthPage)
  },
  {
    path: 'explore/feature-usage',
    counterpart: 'bi',
    settings: 'bi-events',
    group: 'Your features',
    label: 'Feature usage',
    short: 'Usage',
    icon: 'chart-column',
    question: 'What do people use, and how often?',
    load: () =>
      import('./explore/feature-use.page').then((m) => m.FeatureUsePage)
  },
  {
    path: 'explore/feature-logs',
    counterpart: 'logging',
    settings: 'logging',
    group: 'Your features',
    label: 'Feature logs',
    short: 'Logs',
    icon: 'scroll-text',
    question: 'What happened, and where is it recorded?',
    load: () => import('./explore/logs.page').then((m) => m.LogsPage)
  },
  {
    path: 'explore/personal-data',
    counterpart: 'privacy',
    settings: 'privacy',
    group: 'Your app',
    label: 'Personal data',
    icon: 'shield-check',
    question: 'Does personal data stay out of what is sent?',
    load: () =>
      import('./explore/personal-data.page').then((m) => m.PersonalDataPage)
  },
  {
    path: 'explore/when-rum-fails',
    counterpart: 'wire',
    settings: 'rum-broker',
    group: 'Your app',
    label: 'When RUM fails',
    icon: 'cloud-off',
    question: 'What happens to the app when RUM is down?',
    load: () => import('./explore/rum-fails.page').then((m) => m.RumFailsPage)
  },
  {
    path: 'explore/apps-inside-apps',
    counterpart: 'iframe',
    settings: 'delivery',
    group: 'Your app',
    label: 'Apps inside apps',
    icon: 'picture-in-picture-2',
    question: 'How does an embedded app report through the page around it?',
    load: () => import('./explore/embedded.page').then((m) => m.EmbeddedPage)
  }
];

/**
 * Settings, opened from the header rather than listed with the pages: it
 * sets up the run they all share, rather than being one of them. It lies over
 * the page it was opened from, with an address for each section.
 */
export const SHELL_SETTINGS = { path: 'settings', label: 'Settings' };

const routes: Routes = [
  ...[...EXPLORE_PAGES, ...SHELL_PAGES].map(({ path, label, load }) => ({
    path,
    title: `${label} · UI Watchtower Lab`,
    loadComponent: load
  })),
  {
    path: SHELL_SETTINGS.path,
    loadChildren: () =>
      import('./pages/settings.routes').then((m) => m.SETTINGS_ROUTES)
  },
  { path: '**', redirectTo: 'scenarios' }
];

/**
 * The shell: the realm with the real destination. RUM against the lab's
 * mock dataplane (or noop, or the lab's own sink), logs to its mock backend, the broadcast host for
 * the fragment, and the Event Inspector. A settings overlay replaces the
 * lab's own settings, one by one.
 */
export const shellConfig = (options: LabOptions): ApplicationConfig => {
  const { identity, scenarios, logging, bi, inspector } = options.config;
  labShare({
    eventNamespace: identity?.eventNamespace,
    scenarios: { enabled: scenarios?.enabled },
    bi: { enabled: bi?.enabled },
    logging: { enabled: logging?.enabled }
  });

  return {
    providers: [
      provideZoneChangeDetection({ eventCoalescing: true }),
      provideClientHydration(withEventReplay()),
      provideAnimations(),
      provideHttpClient(withFetch()),
      provideRouter(
        routes,
        // Back, when leaving Settings is called off, goes forward again,
        // rather than writing Settings over the page before it.
        withRouterConfig({ canceledNavigationResolution: 'computed' })
      ),
      { provide: LAB_OPTIONS, useValue: options },
      provideUwtTelemetry(
        { ...LAB_DEFAULTS.identity, ...identity },
        // The factory form, read once at startup in an injection context.
        withTelemetryEnabled(() => inject(LAB_OPTIONS).telemetry),
        withLogging({ ...LAB_DEFAULTS.logging, ...logging }),
        withScenarios({ ...LAB_DEFAULTS.scenarios, ...scenarios }),
        withBIEvents({ ...LAB_DEFAULTS.bi, ...bi }),
        withRedaction({
          ...LAB_DEFAULTS.redaction,
          ...labRedaction(options.config.redaction)
        })
      ),
      options.destination === 'noop'
        ? provideUwtTelemetrySink('noop')
        : options.destination === 'custom'
          ? provideUwtTelemetryDestination(LabCustomSink, {
              init: (sink) => sink.init()
            })
          : provideUwtTelemetryRumSink(),
      {
        provide: UWT_RUM_CREDENTIALS_PROVIDER,
        useExisting: LabRumCredentialsProvider
      },
      { provide: UWT_LOG_API_PROVIDER, useExisting: LabLogApiProvider },
      provideUwtTelemetryBroadcastHost(
        labChannel(options.channel === 'shared')
      ),
      provideUwtEventInspector({
        enabled: options.inspector !== 'off',
        ...(options.inspector === 'noshortcut' && { shortcuts: [] }),
        ...inspector
      })
    ]
  };
};

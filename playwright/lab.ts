import {
  APIRequestContext,
  expect,
  FrameLocator,
  Locator,
  Page,
  test as base
} from '@playwright/test';

/** One RUM event as the mock dataplane received it, with its batch's user. */
export interface RumEvent {
  batch: number;
  user: { sessionId?: string; userId?: string };
  type: string;
  metadata: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details: Record<string, any>;
}

/** One log record as the mock log backend stored it. */
export interface LogRecord {
  application: string;
  logger: string;
  level: string;
  message: string;
  context?: string;
  metadata?: Record<string, unknown>;
  error?: { name: string; message: string; stack?: string };
}

export type Telemetry =
  'errors' | 'performance' | 'interaction' | 'http' | 'replay';

/** The lab's mock backend: what it received. */
export class LabBackend {
  private readonly request: APIRequestContext;

  constructor(request: APIRequestContext) {
    this.request = request;
  }

  async rum(): Promise<RumEvent[]> {
    return (await (await this.request.get('/__lab/rum')).json()).events;
  }

  async logs(): Promise<LogRecord[]> {
    return (await this.request.get('/__lab/logs')).json();
  }

  /** What the lab's custom sink was given, with `?destination=custom`. */
  async custom(): Promise<
    { kind: string; eventType?: string; payload?: Record<string, unknown> }[]
  > {
    return (await this.request.get('/__lab/custom')).json();
  }

  async state(): Promise<{
    brokerCalls: number;
    /** Asked of the lab's destinations while the server rendered. */
    serverSends: string[];
  }> {
    return (await this.request.get('/__lab/state')).json();
  }

  /** Waits until the RUM events received satisfy `done`, and returns them. */
  async rumUntil(
    done: (events: RumEvent[]) => boolean,
    timeout = 10_000
  ): Promise<RumEvent[]> {
    let events: RumEvent[] = [];
    await expect
      .poll(async () => done((events = await this.rum())), { timeout })
      .toBe(true);
    return events;
  }

  /**
   * Fails if it is refused: that would leave what the last test sent, failing
   * tests that come later.
   */
  async reset(): Promise<void> {
    const response = await this.request.post('/__lab/reset');
    if (!response.ok()) {
      throw new Error(`/__lab/reset answered ${response.status()}`);
    }
  }
}

/** The library's events for one scenario or BI event name. */
export function named(events: RumEvent[], name: string): RumEvent[] {
  return events.filter(
    (e) =>
      e.type.startsWith('com.uwt.') &&
      (e.details.scenarioName === name || e.details.eventName === name)
  );
}

export const test = base.extend<{
  backend: LabBackend;
  errors: string[];
}>({
  // Every test starts from an empty backend.
  backend: [
    async ({ request }, use) => {
      const backend = new LabBackend(request);
      await backend.reset();
      await use(backend);
    },
    { auto: true }
  ],

  // Page and console errors fail the test — a test's other tabs too, once
  // given to watchErrors.
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      watchErrors(page, errors);
      await use(errors);
      expect(errors, 'page and console errors').toEqual([]);
    },
    { auto: true }
  ]
});

/**
 * Collects `page`'s errors into `errors`. A failed request isn't one: the
 * `fail` broker answers with an error on purpose, and WebKit says so of the
 * lab's own polling when a test leaves the page in the middle of it.
 */
export function watchErrors(page: Page, errors: string[]): void {
  page.on('pageerror', (e) => {
    if (!/\/__lab\/\w+ due to access control checks\.$/.test(e.message)) {
      errors.push(`page: ${e.message}`);
    }
  });
  page.on('console', (m) => {
    if (
      m.type() === 'error' &&
      !m.text().startsWith('Failed to load resource')
    ) {
      errors.push(`console: ${m.text()}`);
    }
  });
}

export { expect };
export type { FrameLocator, Locator, Page };

/**
 * Opens a lab page by its address, e.g. `'bi?telemetry=off'`, with `config` as
 * its settings overlay (`broker`: the mock broker's), and waits until it has
 * hydrated: the server's page shows before it answers clicks.
 */
export async function openLab(
  page: Page,
  address: string,
  config: Record<string, object> = {}
): Promise<void> {
  // One `section.setting` parameter each. A value in JSON reads back as itself,
  // text included, so tests needn't know which text the lab writes plain.
  const overlay = new URLSearchParams(
    Object.entries(config).flatMap(([section, settings]) =>
      Object.entries(settings).map(([key, value]) => [
        `${section}.${key}`,
        JSON.stringify(value)
      ])
    )
  ).toString();
  const query = overlay ? `${address.includes('?') ? '&' : '?'}${overlay}` : '';
  await page.goto(`/${address}${query}`);
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(page.getByRole('main').locator('h1').first()).toBeVisible();
}

/**
 * The header counts this run's settings other than the lab's defaults, and
 * names them on hover: `settings`, such as `Destination: noop`, and no others.
 */
export async function expectChanged(
  page: Page,
  settings: string[]
): Promise<void> {
  const count = page.locator('.lab-changed');
  if (!settings.length) {
    await expect(count).toHaveCount(0);
    return;
  }
  await expect(count).toHaveText(
    new RegExp(`Changed settings:\\s+${settings.length}\\s*$`)
  );
  await count.hover();
  const tooltip = page.getByRole('tooltip');
  for (const setting of settings) {
    await expect(tooltip).toContainText(setting);
  }
  // Out of the way of what comes next.
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
}

/** Waits until RUM has started a session, as the status bar shows; its id. */
export async function sessionStarted(page: Page): Promise<string> {
  const status = page.locator('.lab-status');
  await expect(status).toContainText(/session: [0-9a-f]{8}/, {
    timeout: 15_000
  });
  return (await status.textContent())!.match(/session: ([0-9a-f-]{36})/)![1];
}

/**
 * Moves to another lab page within the app, keeping its state — through the
 * folded nav's button too, as on a narrow screen or beside a pane. Settings
 * opens from the header's icon, over the page and at its section, and is left
 * by closing it.
 */
export async function navigate(page: Page, label: string): Promise<void> {
  if (label === 'Settings') {
    await page
      .locator('.lab-header')
      .getByRole('button', { name: 'Settings', exact: true })
      .click();
    await expect(page.locator('.lab-sheet h1')).toBeVisible();
    return;
  }
  // Settings lies over the nav of the lab's pages: out of it first.
  const sheet = page.locator('.lab-sheet');
  if (await sheet.count()) {
    await sheet.getByRole('button', { name: /^Back to / }).click();
    await expect(sheet).toHaveCount(0);
  }
  const fold = page.locator('.lab-nav__toggle');
  if (
    (await fold.isVisible()) &&
    (await fold.getAttribute('aria-expanded')) !== 'true'
  ) {
    await fold.click();
  }
  await page.locator('.lab-nav').getByRole('link', { name: label }).click();
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(label);
}

/** Moves to a section of Settings within the app, through its list. */
export async function settingsSection(
  page: Page,
  label: string
): Promise<void> {
  const link = page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: label });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
  // For a frame both sections are there, the new one not yet filled in.
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(label);
}

/**
 * Loads the page again, at its address: with every setting it had, if each
 * was written there.
 */
export async function reload(page: Page): Promise<void> {
  await page.reload();
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
}

/** Presses the lab's button with exactly this label. */
export async function press(
  where: Page | FrameLocator | Locator,
  label: string
): Promise<void> {
  await where.getByRole('button', { name: label, exact: true }).first().click();
}

/** Shows one kind of event in the Event Inspector's timeline, or all. */
export async function showKind(
  page: Page,
  kind: 'All' | 'BI' | 'Scenarios' | 'Logs'
): Promise<void> {
  // The toggle's options are radios, each inside the label people click.
  await page
    .locator('uwt-inspector cps-button-toggle label')
    .filter({ hasText: new RegExp(`^\\s*${kind} \\d+\\s*$`) })
    .click();
}

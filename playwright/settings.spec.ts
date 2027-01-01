import {
  applyAndReload,
  expect,
  LogRecord,
  named,
  navigate,
  openLab,
  Page,
  press,
  sessionStarted,
  settingsSection,
  test
} from './lab';

/** The gear's tooltip is gone: while it shows, Escape only hides it. */
const noTooltip = (page: Page) =>
  expect(page.getByRole('tooltip')).toHaveCount(0);

/** The Event Inspector opens as a pane, beside the page's buttons. */
const asPane = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem(
      'ngx-ui-watchtower.eventInspector',
      JSON.stringify({ dock: 'right' })
    )
  );

/** Picks the option starting with `option` in the select labelled `label`, from the keyboard. */
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).press('ArrowDown');
  await page.getByRole('option', { name: new RegExp(`^${option}`) }).click();
}

const toggle = (page: Page, label: string) =>
  page
    .locator('cps-switch', { hasText: label })
    .locator('label.cps-switch')
    .click();

const fill = (page: Page, label: string, value: string) =>
  page.locator('cps-input', { hasText: label }).locator('input').fill(value);

/** What the select labelled `label` shows as chosen. */
const shown = (page: Page, label: string) =>
  page
    .locator('cps-select', { hasText: label })
    .locator('[data-testid="cps-select-selected-value"]');

/** The bar listing the changes not applied yet. */
const pending = (page: Page) =>
  page.getByRole('region', { name: 'Changes not applied' });

/** The library's settings as JSON, in their own section. */
async function json(page: Page) {
  await settingsSection(page, 'Configuration as JSON');
  return page.getByRole('textbox', { name: 'Settings (JSON)' });
}

/** The settings in effect, in their own section. */
async function effective(page: Page) {
  await settingsSection(page, 'Effective configuration');
  return page.locator('.lab-readout');
}

/** Waits for the log backend to hold one record, and returns it. */
async function onlyLog(backend: {
  logs(): Promise<LogRecord[]>;
}): Promise<LogRecord> {
  await expect.poll(async () => (await backend.logs()).length).toBe(1);
  return (await backend.logs())[0];
}

/** Settings, over the page it was opened from. */
const sheet = (page: Page) => page.locator('.lab-sheet');

/** The question before Settings closes with changes not applied. */
const question = (page: Page) => page.getByRole('dialog');

const gear = (page: Page) =>
  page
    .locator('.lab-header')
    .getByRole('button', { name: 'Settings', exact: true });

test("Settings opens from the header's Settings icon, over the page it was opened from, and closes back to it", async ({
  page
}) => {
  await openLab(page, 'logging?destination=noop');
  // Not a page among the others: in the header, not in the nav.
  const nav = page.locator('.lab-nav');
  await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await expect(
    nav.getByRole('list', { name: 'Tools' }).getByRole('link')
  ).toHaveText(['Event Inspector', 'On the wire']);

  const icon = gear(page);
  await expect(icon).toHaveAttribute('aria-pressed', 'false');
  await icon.click();
  await expect(page).toHaveURL(/\/settings\/logging\?destination=noop$/);
  await expect(page).toHaveTitle('Logging · Settings · UI Watchtower Lab');
  await expect(icon).toHaveAttribute('aria-pressed', 'true');
  // The lab's nav stays in sight, the page still marked in it, out of reach.
  await expect(nav).toHaveAttribute('inert', '');
  await expect(nav.locator('li a[aria-current="page"]')).toHaveText('Logging');

  // Closing would drop a change not applied: it asks first.
  await choose(page, 'Minimum level', 'warn');
  const close = page.getByRole('button', { name: 'Back to Logging' });
  await close.click();
  await expect(question(page)).toContainText('1 change not applied');
  await expect(question(page)).toContainText('Logging › Minimum level');
  await press(page, 'Keep editing');
  await expect(question(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings\/logging/);

  // Applied, the page reloads, and still closes back to Logging.
  await applyAndReload(page);
  await close.click();
  await expect(page).toHaveURL(/\/logging\?destination=noop&logging\./);
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'Logging'
  );
  await expect(icon).toHaveAttribute('aria-pressed', 'false');
  await expect(nav).not.toHaveAttribute('inert');
});

test('Settings opens at the section about the page it is opened from', async ({
  page
}) => {
  const sections: Record<string, string> = {
    scenarios: 'Scenarios',
    bi: 'BI events',
    logging: 'Logging',
    identity: 'App identity',
    privacy: 'Privacy & redaction',
    // It flushes, and Delivery has what waits for that.
    lifecycle: 'Delivery',
    // Embedded apps report over the broadcast channel, set there too.
    iframe: 'Delivery',
    'web-fragment': 'Delivery',
    'event-inspector': 'Event Inspector',
    wire: 'RUM broker',
    // About all of it.
    explore: 'Overview',
    'explore/feature-health': 'Scenarios',
    'explore/feature-usage': 'BI events',
    'explore/feature-logs': 'Logging',
    'explore/personal-data': 'Privacy & redaction',
    'explore/when-rum-fails': 'RUM broker',
    'explore/apps-inside-apps': 'Delivery'
  };
  for (const [path, section] of Object.entries(sections)) {
    await openLab(page, path);
    await gear(page).click();
    await expect(sheet(page).locator('h1'), path).toHaveText(section);
    await expect(
      page
        .getByRole('navigation', { name: 'Settings sections' })
        .locator('a[aria-current="page"]'),
      path
    ).toHaveText(section);
  }
});

test('opened from an Explore page, Settings keeps Explore around it, and leads back to that page', async ({
  page
}) => {
  await openLab(page, 'explore/feature-usage?destination=noop');
  await gear(page).click();
  await expect(page).toHaveURL(/\/settings\/bi-events\?destination=noop$/);
  const nav = page.locator('.lab-nav');
  await expect(nav.locator('.lab-area__option--current')).toHaveText('Explore');
  await expect(nav.locator('li a[aria-current="page"]')).toHaveText('Usage');
  // The Workbench's own, as before Settings opened.
  await expect(page.locator('.lab-chips, .lab-status')).toHaveCount(0);

  await page.getByRole('button', { name: 'Back to Feature usage' }).click();
  await expect(page).toHaveURL(/\/explore\/feature-usage\?destination=noop$/);
  await expect(page.getByRole('main').locator('h1')).toHaveText(
    'Feature usage'
  );

  // And the lab still opens in Explore next time.
  await page.goto('/');
  await expect(page).toHaveURL(/\/explore$/);
});

test('an Explore page leads to its settings without leaving Explore', async ({
  page
}) => {
  await openLab(page, 'explore/when-rum-fails');
  await page.getByRole('link', { name: 'Settings › RUM broker' }).click();
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'RUM broker'
  );
  await page.getByRole('button', { name: 'Back to When RUM fails' }).click();
  await expect(page).toHaveURL(/\/explore\/when-rum-fails$/);

  // Settings is part of neither area: the switch leads to a Workbench page.
  await page
    .getByRole('group', { name: 'Lab area' })
    .getByRole('link', { name: 'Workbench' })
    .click();
  await expect(page).toHaveURL(/\/wire$/);
});

test("the header's Settings button toggles it, and every way out asks before dropping changes not applied", async ({
  page
}) => {
  await openLab(page, 'logging?destination=noop');
  const icon = gear(page);
  const home = page.locator('.lab-header').getByRole('link', {
    name: 'UI Watchtower Lab',
    exact: true
  });
  await icon.click();
  await expect(page).toHaveURL(/\/settings\/logging\?destination=noop$/);
  await icon.click();
  await expect(page).toHaveURL(/\/logging\?destination=noop$/);
  await expect(sheet(page)).toHaveCount(0);
  await expect(icon).toHaveAttribute('aria-pressed', 'false');

  await icon.click();
  await choose(page, 'Minimum level', 'warn');
  await settingsSection(page, 'Overview');
  // Back within Settings leaves nothing behind: the next Back leaves it.
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/logging\?destination=noop$/);

  const ways = [
    () => icon.click(),
    () => home.click(),
    () => page.goBack(),
    async () => {
      const inspector = page.locator('.lab-header-button');
      await inspector.focus();
      await noTooltip(page);
      await inspector.press('Escape');
    }
  ];
  for (const leave of ways) {
    await leave();
    await expect(question(page).getByRole('heading')).toHaveText(
      'Close Settings with 1 change not applied?'
    );
    await press(page, 'Keep editing');
    await expect(question(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/settings\/logging\?destination=noop$/);
    await expect(pending(page)).toBeVisible();
  }
  await expect(icon).toHaveAttribute('aria-pressed', 'true');

  // Told to discard, Back leaves, to the page before Settings.
  await page.goBack();
  await press(page, 'Discard and close');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/logging\?destination=noop$/);
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'Logging'
  );
});

test('Settings closes with its changes applied, to where the way out leads', async ({
  page
}) => {
  await openLab(page, 'bi');
  await gear(page).click();
  await settingsSection(page, 'Logging');
  await choose(page, 'Minimum level', 'warn');
  await page.locator('.lab-header .lab-home').click();
  await press(page, 'Apply and close');
  await expect(page).toHaveURL(/\/explore\?logging\.minLevel=warn$/);
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(sheet(page)).toHaveCount(0);

  // What can't be applied isn't: Settings stays, and says why.
  await openLab(page, 'settings/json');
  await page.getByRole('textbox', { name: 'Settings (JSON)' }).fill('[1, 2]');
  await gear(page).click();
  await press(page, 'Apply and close');
  await expect(pending(page).getByRole('alert')).toContainText(
    'Not a JSON object.'
  );
  await expect(page).toHaveURL(/\/settings\/json$/);
});

test('opening Settings focuses its title, and closing it the button that opened it', async ({
  page
}) => {
  await openLab(page, 'bi');
  await gear(page).click();
  await expect(
    sheet(page).getByText('Settings', { exact: true })
  ).toBeFocused();
  // The page's menu is under it, out of the keyboard's reach.
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('combobox', { name: 'Find a setting' })
  ).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  expect(
    await page.evaluate(() => !!document.activeElement?.closest('.lab-nav'))
  ).toBe(false);

  await page.getByRole('button', { name: 'Back to BI events' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(gear(page)).toBeFocused();
});

test('Escape closes Settings, but a list open in it first', async ({
  page
}) => {
  await openLab(page, 'bi');
  await gear(page).click();
  await settingsSection(page, 'Logging');
  await noTooltip(page);
  const options = page.getByRole('option');

  await page
    .getByRole('combobox', { name: 'Minimum level' })
    .press('ArrowDown');
  await expect(options.first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();

  await page.getByRole('combobox', { name: 'Find a setting' }).fill('redact');
  await expect(options.first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/bi$/);
  await expect(gear(page)).toBeFocused();
});

test("Settings' list of sections is beside its main content, as the lab's nav is", async ({
  page
}) => {
  await openLab(page, 'bi');
  const main = page.getByRole('main');
  await expect(main.getByRole('navigation')).toHaveCount(0);

  await navigate(page, 'Settings');
  await expect(main).toHaveCount(1);
  await expect(main.getByRole('navigation')).toHaveCount(0);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('BI events');
});

test('Settings lies between the header and the status bar, the edge of the menu in sight beside it', async ({
  page
}) => {
  const box = async (selector: string) => {
    const { x, y, width, height } = (await page
      .locator(selector)
      .boundingBox())!;
    return { left: x, top: y, right: x + width, bottom: y + height };
  };
  await openLab(page, 'bi');
  const menu = await box('.lab-nav');
  await navigate(page, 'Settings');
  const over = await box('.lab-sheet');
  expect(over.left).toBeGreaterThan(menu.left + 40);
  expect(over.left).toBeLessThan(menu.right);
  expect(over.right).toBeLessThan(1440);
  expect(over.top).toBeGreaterThan((await box('.lab-header')).bottom);
  // Clear of the status bar, so all four corners are seen, rounded.
  expect(over.bottom).toBeLessThan((await box('.lab-status')).top);
  await expect(sheet(page)).toHaveCSS('border-radius', '12px');

  // What it shows says so on every section, and scrolls inside it.
  await settingsSection(page, 'Configuration as JSON');
  await expect(
    sheet(page).getByText('Settings', { exact: true })
  ).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight
    )
  ).toBe(0);

  // Explore has no status bar: further down, short of the window's edge.
  await openLab(page, 'explore');
  await navigate(page, 'Settings');
  const inExplore = await box('.lab-sheet');
  expect(inExplore.bottom).toBeGreaterThan(over.bottom);
  expect(inExplore.bottom).toBeLessThan(900);

  // The dimmed part leads back too.
  await page.mouse.click(20, 500);
  await expect(page).toHaveURL(/\/explore$/);
});

test('beside a docked Event Inspector, Settings keeps to the room the lab has left', async ({
  page
}) => {
  await asPane(page);
  await openLab(page, 'settings/logging');
  await page.locator('.lab-header-button').click();
  const pane = page.locator('uwt-inspector-pane');
  await expect(pane).toBeVisible();
  await expect
    .poll(async () => {
      const over = (await sheet(page).boundingBox())!;
      const right = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.body).paddingRight)
      );
      return right > 0 && over.x + over.width <= 1440 - right;
    })
    .toBe(true);
});

test('above an Event Inspector docked at the bottom, Settings ends before it, its changes in reach', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'ngx-ui-watchtower.eventInspector',
      JSON.stringify({ dock: 'bottom' })
    )
  );
  await openLab(page, 'settings/logging');
  await page.locator('.lab-header-button').click();
  await expect(page.locator('uwt-inspector-pane')).toBeVisible();
  await toggle(page, 'Mirror errors to RUM');
  await expect
    .poll(async () => {
      const over = (await sheet(page).boundingBox())!;
      const status = (await page.locator('.lab-status').boundingBox())!;
      return over.y + over.height < status.y;
    })
    .toBe(true);
  await pending(page).getByRole('button', { name: 'Discard' }).click();
  await expect(pending(page)).toHaveCount(0);
});

test('in a very short window, as when zoomed in, every setting can still be reached', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await openLab(page, 'settings/logging');
  await toggle(page, 'Mirror errors to RUM');
  await expect(pending(page)).toBeVisible();
  for (const setting of [
    page.getByRole('combobox', { name: 'Minimum level' }),
    page.locator('.lab-field', { hasText: 'Redact log values' }).locator('p'),
    page.getByRole('button', { name: 'Apply and reload' })
  ]) {
    await setting.first().scrollIntoViewIfNeeded();
    // Not 1: part of a pixel may be cut off.
    await expect(setting.first()).toBeInViewport({ ratio: 0.95 });
  }
});

test("Settings' list of sections looks as the lab's nav does: its lettering, and a divider above each area", async ({
  page
}) => {
  const look = (selector: string, index = 0): Promise<string[]> =>
    page
      .locator(selector)
      .nth(index)
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return [
          style.font,
          style.borderTop,
          style.paddingTop,
          style.marginLeft,
          style.marginRight
        ];
      });

  await openLab(page, 'bi');
  // The second group: the first has nothing above it to divide it from.
  const group = await look('.lab-nav__group', 1);
  // A row of the nav, not the area switch above them.
  const link = await look('.lab-nav li a:not(.active)');

  await navigate(page, 'Settings');
  // Every area, the first too, under Overview.
  const areas = await page.locator('.lab-settings__area').count();
  for (let index = 0; index < areas; index++) {
    expect(await look('.lab-settings__area', index)).toEqual(group);
  }
  expect(await look('.lab-settings__nav li a:not(.active)')).toEqual(link);
});

test('each section of Settings is a page of its own, listed by area, saying how it applies', async ({
  page
}) => {
  await openLab(page, 'settings?destination=noop');
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  const areas = {
    Library: [
      'App identity',
      'Delivery',
      'Scenarios',
      'BI events',
      'Logging',
      'Privacy & redaction',
      'Event Inspector'
    ],
    'Mock backend': ['RUM broker', 'App monitor'],
    Diagnostics: ['Debug flags'],
    Advanced: ['Configuration as JSON', 'Effective configuration']
  };
  // Each named first: Delivery goes on with its marks, as noop is modified.
  for (const [area, labels] of Object.entries(areas)) {
    await expect(
      sections.getByRole('list', { name: area }).getByRole('link')
    ).toHaveText(labels.map((label) => new RegExp(`^${label}`)));
  }

  const main = page.getByRole('main');
  await settingsSection(page, 'Logging');
  await expect(page).toHaveURL(/\/settings\/logging\?destination=noop$/);
  await expect(page).toHaveTitle('Logging · Settings · UI Watchtower Lab');
  await expect(main).toContainText('In the URL · applies on reload');
  await settingsSection(page, 'RUM broker');
  await expect(main).toContainText(
    "On the lab's server, for every tab · applies on reload"
  );
  await settingsSection(page, 'Debug flags');
  await expect(main).toContainText(
    'In this browser, where the library reads them · applies at once'
  );
});

test('changes wait in one bar across the sections, marked in their list, until discarded', async ({
  page
}) => {
  await openLab(page, 'settings/logging');
  const bar = pending(page);
  await expect(bar).toHaveCount(0);

  await choose(page, 'Minimum level', 'warn');
  await expect(bar).toContainText('1 change not applied');
  await expect(bar).toContainText('Logging › Minimum level');
  await settingsSection(page, 'Scenarios');
  await toggle(page, 'Lifecycle step events');
  await expect(bar).toContainText('2 changes not applied');
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(
    sections.getByRole('link', { name: /changes not applied/ })
  ).toHaveCount(2);
  await expect(
    sections.getByRole('link', { name: 'Logging (changes not applied)' })
  ).toBeVisible();

  // Kept while the sections change.
  await settingsSection(page, 'Logging');
  await expect(shown(page, 'Minimum level')).toHaveText(
    'warn — warnings and errors'
  );

  await bar.getByRole('link', { name: 'Review' }).click();
  const review = page.locator('lab-settings-overview');
  await expect(review.locator('h1')).toHaveText('Overview');
  await expect(review).toContainText('Logging › Minimum level');
  await expect(review).toContainText('log → warn');
  await expect(review).toContainText('Scenarios › Lifecycle step events');
  await expect(review).toContainText('off → on');

  await press(page, 'Discard');
  await expect(bar).toHaveCount(0);
  await expect(review).toContainText('Nothing');
  await settingsSection(page, 'Logging');
  await expect(shown(page, 'Minimum level')).toHaveText('log — everything');
});

test('a setting set back as it was is no change', async ({ page }) => {
  await openLab(page, 'settings/scenarios');
  await toggle(page, 'Lifecycle step events');
  await expect(pending(page)).toBeVisible();
  await toggle(page, 'Lifecycle step events');
  await expect(pending(page)).toHaveCount(0);
});

test("JSON that isn't an object: its controls say why they're off, and Apply's bar shows the way to fix it", async ({
  page
}) => {
  await openLab(page, 'settings/json');
  await page.getByRole('textbox', { name: 'Settings (JSON)' }).fill('[1, 2]');
  await settingsSection(page, 'Logging');
  await expect(page.locator('lab-settings-section')).toContainText(
    "These controls are off while the JSON in Configuration as JSON isn't an object."
  );

  await press(page, 'Apply and reload');
  const problem = pending(page).getByRole('alert');
  await expect(problem).toContainText(
    'Configuration as JSON: Not a JSON object.'
  );
  await problem.getByRole('link', { name: 'Configuration as JSON' }).click();
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'Configuration as JSON'
  );
  await expect(page.locator('.lab-header')).not.toContainText('config:');
});

test('on a narrow screen, the sections of Settings fold into a picker', async ({
  page
}) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await openLab(page, 'settings/logging');
  await expect(
    page.getByRole('navigation', { name: 'Settings sections' })
  ).toBeHidden();
  await expect(shown(page, 'Section')).toHaveText('Library › Logging');
  // The way out stays, by its cross alone.
  const back = page.getByRole('button', { name: 'Back to Scenarios' });
  await expect(back).toBeInViewport({ ratio: 1 });
  expect((await back.boundingBox())!.width).toBeLessThan(60);
  // Nothing beside it: as wide as the window.
  expect((await sheet(page).boundingBox())!.width).toBe(800);
  // The search stays, above the picker.
  await expect(
    page.getByRole('combobox', { name: 'Find a setting' })
  ).toBeVisible();

  await choose(page, 'Section', 'Library › Scenarios');
  await expect(page).toHaveURL(/\/settings\/scenarios$/);
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'Scenarios'
  );
});

test("a setting other than the lab's default is marked, with its default and a Reset that waits to be applied", async ({
  page
}) => {
  await openLab(page, 'settings/bi-events', { bi: { dedupWindowMs: 0 } });
  const field = page.locator('.lab-field', { hasText: 'BI dedup window' });
  await expect(field).toContainText('Modified');
  await expect(field).toContainText('Lab default: 400');
  await expect(
    page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: 'BI events (1 modified)' })
  ).toBeVisible();

  await field
    .getByRole('button', {
      name: 'Reset BI dedup window, ms to the lab default'
    })
    .click();
  await expect(field).toContainText('Not applied');
  // The control shows what the next load will have: the lab's default.
  await expect(field.locator('input')).toHaveValue('400');
  await expect(pending(page)).toContainText('BI events › BI dedup window, ms');
  await field.getByRole('button', { name: 'Undo BI dedup window, ms' }).click();
  await expect(pending(page)).toHaveCount(0);
  await expect(field).toContainText('Modified');
  await expect(field.locator('input')).toHaveValue('0');

  await field.getByRole('button', { name: /^Reset/ }).click();
  await applyAndReload(page);
  await expect(page.locator('.lab-header')).not.toContainText('config:');
  await expect(
    page.locator('.lab-field', { hasText: 'BI dedup window' })
  ).not.toContainText('Modified');
});

test("the overview lists what differs from the lab's defaults: a debug flag resets at once, the rest wait to be applied", async ({
  page,
  backend
}) => {
  await backend.setBrokerMode('null');
  await page.addInitScript(() => localStorage.setItem('debugBI', 'true'));
  await openLab(page, 'settings?destination=noop', {
    logging: { minLevel: 'warn' }
  });
  const review = page.locator('lab-settings-overview');
  const modified = review.locator('.lab-card', {
    hasText: "Different from the lab's defaults"
  });
  for (const text of [
    'Delivery › Destination',
    'rum → noop',
    'Logging › Minimum level',
    'log → warn',
    'RUM broker › Answer /rum/init with',
    'ok → null',
    'Debug flags › debugBI',
    'off → on'
  ]) {
    await expect(modified).toContainText(text);
  }
  // By where each is kept, so it's plain what a link carries.
  const places: [string, string[]][] = [
    ['In the URL', ['Delivery › Destination', 'Logging › Minimum level']],
    [
      "On the lab's server, for every tab",
      ['RUM broker › Answer /rum/init with']
    ],
    ['In this browser, where the library reads them', ['Debug flags › debugBI']]
  ];
  for (const [place, settings] of places) {
    await expect(
      modified.getByRole('list', { name: place }).getByRole('link')
    ).toHaveText(settings);
  }

  await modified
    .getByRole('button', { name: 'Reset debugBI to the lab default' })
    .click();
  await expect(modified).not.toContainText('debugBI');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('debugBI')))
    .toBeNull();
  await expect(pending(page)).toHaveCount(0);

  await modified
    .getByRole('button', { name: 'Reset Destination to the lab default' })
    .click();
  const waiting = review.locator('.lab-card', { hasText: 'Not applied yet' });
  await expect(waiting).toContainText('Delivery › Destination');
  await expect(waiting).toContainText('noop → rum');
  await waiting.getByRole('button', { name: 'Undo Destination' }).click();
  await expect(pending(page)).toHaveCount(0);
});

test("the mock broker's answer, other than its default, is marked in its sections", async ({
  page,
  backend
}) => {
  await backend.setBrokerMode('null');
  await backend.setTelemetries(['errors']);
  await backend.setBrokerConfig({ sessionSampleRate: 0.5 });
  await openLab(page, 'settings/rum-broker');
  await expect(
    page.locator('.lab-field', { hasText: 'Answer /rum/init with' })
  ).toContainText('Lab default: ok');
  await expect(
    page.locator('.lab-field', { hasText: 'Telemetries' })
  ).toContainText("Lab default: the library's default");
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(
    sections.getByRole('link', { name: 'RUM broker (2 modified)' })
  ).toBeVisible();
  await expect(
    sections.getByRole('link', { name: 'App monitor (1 modified)' })
  ).toBeVisible();

  await settingsSection(page, 'App monitor');
  await expect(
    page.locator('.lab-field', { hasText: 'Session sample rate' })
  ).toContainText('Lab default: 1');
});

test("the header's chips lead to their settings", async ({ page }) => {
  await openLab(page, 'bi', { bi: { dedupWindowMs: 0 } });
  const header = page.locator('.lab-header');
  const title = page.getByRole('main').locator('h1').first();
  await header.getByRole('link', { name: 'destination: rum' }).click();
  await expect(page).toHaveURL(
    /\/settings\/delivery\?bi\.dedupWindowMs=0#start\.destination$/
  );
  await expect(title).toHaveText('Delivery');
  await header.getByRole('link', { name: 'broker: ok' }).click();
  await expect(title).toHaveText('RUM broker');
  await header.getByRole('link', { name: 'config: custom' }).click();
  await expect(title).toHaveText('Overview');

  // Folded behind Run settings, they lead there too, and fold away.
  await page.setViewportSize({ width: 1024, height: 768 });
  await header.getByText('Run settings').click();
  const panel = header.locator('.lab-run-settings__panel');
  await panel.getByRole('link', { name: 'telemetry: on' }).click();
  await expect(title).toHaveText('Delivery');
  await expect(panel).toBeHidden();
});

test('each setting says what it does, as the documentation of what it sets has it', async ({
  page
}) => {
  await openLab(page, 'settings/logging');
  // Read out with its control, where the kit's control takes a description.
  await expect(
    page.getByRole('combobox', { name: 'Minimum level' })
  ).toHaveAccessibleDescription(/Records below this severity are discarded/);
  await expect(
    page.locator('.lab-field', { hasText: 'Mirror errors to RUM' })
  ).toContainText('logger.error calls go to RUM as errors too');

  await settingsSection(page, 'App monitor');
  await expect(
    page.getByRole('spinbutton', { name: /Session sample rate/ })
  ).toHaveAccessibleDescription(/share of sessions RUM records/);
});

test('a setting is found by its name, its name in the JSON or what it does, and shown in its section', async ({
  page
}) => {
  await openLab(page, 'settings/scenarios');
  const search = page.getByRole('combobox', { name: 'Find a setting' });
  const results = page.getByRole('option');
  const found = page.locator('.lab-field--found');
  // Once shown, the setting's control has the focus, and the page has
  // scrolled to it: searching on before then, the focus or the scroll would
  // arrive with the list open, and close it, as the kit closes its lists.
  const shownFocused = async () => {
    await expect(
      found.locator('input, [role="combobox"]').first()
    ).toBeFocused();
    // A scroll's event comes with the next frame.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    );
  };

  // "redact" finds every place that redacts, and the section that does most.
  await search.fill('redact');
  for (const name of [
    'Redact scenario payloads',
    'Redact log values',
    'Redact BI payloads',
    'Privacy & redaction'
  ]) {
    await expect(results.filter({ hasText: name }).first()).toBeVisible();
  }
  await results.filter({ hasText: 'Redact log values' }).click();
  await expect(page).toHaveURL(/\/settings\/logging#logging\.redact$/);
  await expect(found).toContainText('Redact log values');
  await expect(found.getByRole('switch')).toBeFocused();
  await shownFocused();
  // Emptied, for the next search.
  await expect(search).toHaveValue('');

  await search.fill('dedupWindowMs');
  await results.filter({ hasText: 'BI dedup window' }).click();
  await expect(page).toHaveURL(/\/settings\/bi-events#bi\.dedupWindowMs$/);
  await shownFocused();

  await search.fill('Luhn');
  await results.filter({ hasText: 'Value patterns scanned' }).click();
  await expect(page).toHaveURL(
    /\/settings\/privacy#redaction\.scanValuePatterns$/
  );
  await shownFocused();

  // The mock broker's answer and the debug flags are settings like the rest.
  await search.fill('debugBI');
  await results.filter({ hasText: 'debugBI' }).click();
  await expect(page).toHaveURL(/\/settings\/debug-flags#debug\.debugBI$/);
  await expect(found).toContainText('debugBI');
  await shownFocused();
});

test('"/" goes to the search, but in a field it is typed', async ({ page }) => {
  await openLab(page, 'settings/app-identity');
  await page.locator('lab-settings-section h1').click();
  const search = page.getByRole('combobox', { name: 'Find a setting' });
  // The field says what the key does: a bare "/" says nothing.
  await expect(search).toHaveAttribute(
    'placeholder',
    'Find a setting (press /)'
  );
  await page.keyboard.press('/');
  await expect(search).toBeFocused();

  const version = page
    .locator('cps-input', { hasText: 'Version' })
    .locator('input');
  await version.fill('2');
  await version.press('/');
  await expect(version).toHaveValue('2/');
});

test('Settings applies an overlay, shows it in effect, and goes back', async ({
  page
}) => {
  await openLab(page, 'settings/json');
  const header = page.locator('.lab-header');
  await expect(header).not.toContainText('config:');

  await page
    .getByRole('textbox', { name: 'Settings (JSON)' })
    .fill('{ "bi": { "dedupWindowMs": 0 } }');
  await applyAndReload(page);
  await expect(header).toContainText('config: custom');
  await expect(await effective(page)).toContainText('"dedupWindowMs": 0');

  await settingsSection(page, 'Overview');
  await press(page, "Reset all to the lab's defaults");
  await applyAndReload(page);
  await expect(header).not.toContainText('config:');
  await expect(await effective(page)).toContainText('"dedupWindowMs": 400');
});

test("Reset all puts every setting back to the lab's default, to apply with the rest, a debug flag at once", async ({
  page,
  backend
}) => {
  await backend.setBrokerMode('null');
  await openLab(page, 'settings/debug-flags?destination=noop', {
    logging: { minLevel: 'warn' }
  });
  await toggle(page, 'debugBI');
  await settingsSection(page, 'Overview');

  await press(page, "Reset all to the lab's defaults");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('debugBI')))
    .toBeNull();
  for (const change of [
    'Delivery › Destination',
    'Logging › Minimum level',
    'RUM broker › Answer /rum/init with'
  ]) {
    await expect(pending(page)).toContainText(change);
  }

  await applyAndReload(page);
  expect(new URL(page.url()).search).toBe('');
  expect((await backend.state()).brokerMode).toBe('ok');
  await expect(
    page
      .locator('lab-settings-overview .lab-card', {
        hasText: "Different from the lab's defaults"
      })
      .getByText('Nothing')
  ).toBeVisible();
});

test('Settings checks the overlay against the library: no unknown setting, no wrong type', async ({
  page
}) => {
  await openLab(page, 'settings/json');
  const overlay = page.getByRole('textbox', { name: 'Settings (JSON)' });
  const settings = page.locator('lab-settings-page');

  await overlay.fill('{ "bi": { "dedupWindow": 0 } }');
  await press(page, 'Apply and reload');
  await expect(settings).toContainText(`"bi.dedupWindow" isn't a setting`);

  await overlay.fill('{ "bi": { "dedupWindowMs": "0" } }');
  await press(page, 'Apply and reload');
  await expect(settings).toContainText(
    '"bi.dedupWindowMs" should be a number.'
  );

  await overlay.fill('{ "scenario": {} }');
  await press(page, 'Apply and reload');
  await expect(settings).toContainText(`"scenario" isn't a section`);

  // Own settings only: what every object inherits is none.
  await overlay.fill('{ "toString": {} }');
  await press(page, 'Apply and reload');
  await expect(settings).toContainText(`"toString" isn't a section`);
  // Never applied.
  await expect(page.locator('.lab-header')).not.toContainText('config:');
});

test('Settings checks types against the library, not a wrong value in effect', async ({
  page
}) => {
  await openLab(page, 'settings/json', { bi: { dedupWindowMs: '500' } });
  const overlay = page.getByRole('textbox', { name: 'Settings (JSON)' });

  await overlay.fill('{ "bi": { "dedupWindowMs": 600 } }');
  await press(page, 'Apply and reload');
  // Applied: the page reloads with it.
  await expect
    .poll(() => new URL(page.url()).search)
    .toBe('?bi.dedupWindowMs=600');
});

test('Settings controls write the common options into the overlay', async ({
  page
}) => {
  await openLab(page, 'settings/json');
  await expect(
    page.getByRole('textbox', { name: 'Settings (JSON)' })
  ).toHaveValue('{}');

  await settingsSection(page, 'Scenarios');
  await toggle(page, 'Lifecycle step events');
  await settingsSection(page, 'BI events');
  await fill(page, 'BI dedup window', '250');
  const overlay = await json(page);
  await expect(overlay).toHaveValue(/"emitLifecycleEvents": true/);
  await expect(overlay).toHaveValue(/"dedupWindowMs": 250/);

  await applyAndReload(page);
  const readout = await effective(page);
  await expect(readout).toContainText('"emitLifecycleEvents": true');
  await expect(readout).toContainText('"dedupWindowMs": 250');
});

test('eventNamespace renames the event types, and the inspector still sorts them', async ({
  page,
  backend
}) => {
  await asPane(page);
  await openLab(page, 'bi', { identity: { eventNamespace: 'com.acme' } });
  await sessionStarted(page);
  await page.locator('.lab-header-button').click();
  await press(page, 'Track a click');

  await backend.rumUntil((e) =>
    e.some(
      (event) =>
        event.type === 'com.acme.bi' &&
        event.details.eventName === 'lab_button_clicked'
    )
  );
  await expect(page.locator('uwt-inspector-timeline')).toContainText(
    'lab_button_clicked'
  );
});

test('scenario settings: step events, user timings, and a step limit', async ({
  page,
  backend
}) => {
  // The library clears each measure once made; an observer still sees it.
  await page.addInitScript(() => {
    const seen: string[] = ((window as { labMeasures?: string[] }).labMeasures =
      []);
    new PerformanceObserver((list) =>
      seen.push(...list.getEntries().map((e) => e.name))
    ).observe({ entryTypes: ['measure'] });
  });
  await openLab(page, 'scenarios', {
    scenarios: { emitLifecycleEvents: true, userTimings: true, maxSteps: 2 }
  });
  await sessionStarted(page);
  await press(page, 'Complete, with 3 steps');

  const events = await backend.rumUntil((e) =>
    named(e, 'lab-happy-path').some((x) => x.type === 'com.uwt.scenario')
  );
  const happy = named(events, 'lab-happy-path');
  const of = (type: string) => happy.filter((e) => e.type === type);
  expect(of('com.uwt.scenario')[0].details).toMatchObject({
    stepCount: 3,
    exceededStepsLimit: true
  });
  // Only stored steps are sent on their own: two, not three.
  expect(of('com.uwt.scenario.step').map((e) => e.details.name)).toEqual([
    'fetch',
    'validate'
  ]);
  expect(
    await page.evaluate(
      () => (window as { labMeasures?: string[] }).labMeasures
    )
  ).toContain('lab-happy-path [fetch]');
});

test('BI dedup can be switched off', async ({ page, backend }) => {
  await openLab(page, 'bi', { bi: { dedupWindowMs: 0 } });
  await sessionStarted(page);
  await press(page, 'Fire twice at once');
  await press(page, 'Track a click');
  const events = await backend.rumUntil(
    (e) => named(e, 'lab_button_clicked').length > 0
  );
  expect(named(events, 'lab_double_fired')).toHaveLength(2);
});

test('scenarios turned off in Settings send nothing, and their page says so, while RUM and BI events carry on', async ({
  page,
  backend
}) => {
  await openLab(page, 'settings/scenarios');
  await toggle(page, 'Scenarios (scenarios.enabled)');
  await applyAndReload(page);
  expect(new URL(page.url()).search).toBe('?scenarios.enabled=false');

  await navigate(page, 'Scenarios');
  await expect(
    page.getByRole('button', { name: 'Start scenario' })
  ).toBeDisabled();
  await expect(page.locator('lab-live-scenario')).toContainText(
    'Scenarios are off in this run'
  );
  await expect(page.locator('lab-results')).toContainText(
    'Off in this run: scenarios.'
  );
  await press(page, 'Complete, with 3 steps');

  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  const events = await backend.rumUntil(
    (e) => named(e, 'lab_button_clicked').length > 0
  );
  expect(events.filter((e) => e.type.startsWith('com.uwt.scenario'))).toEqual(
    []
  );
  expect(events.some((e) => e.type.includes('page_view'))).toBe(true);
});

test('BI events and logging turned off send nothing, while scenarios carry on', async ({
  page,
  backend
}) => {
  await openLab(page, 'bi', {
    bi: { enabled: false },
    logging: { enabled: false }
  });
  await expect(page.locator('lab-results')).toContainText(
    'Off in this run: BI events, logging.'
  );
  await press(page, 'Track a click');
  await navigate(page, 'Logging');
  await press(page, 'error, with an Error');
  await navigate(page, 'Scenarios');
  await press(page, 'Complete, with 3 steps');

  const events = await backend.rumUntil(
    (e) => named(e, 'lab-happy-path').length > 0
  );
  expect(events.filter((e) => e.type === 'com.uwt.bi')).toEqual([]);
  expect(events.filter((e) => e.type.includes('js_error'))).toEqual([]);
  expect(await backend.logs()).toEqual([]);
});

test('logging settings: a higher floor, and errors not mirrored to RUM', async ({
  page,
  backend
}) => {
  await openLab(page, 'logging', {
    logging: { minLevel: 'warn', mirrorErrorsToRum: false }
  });
  await sessionStarted(page);
  await press(page, 'log');
  await press(page, 'warn');
  await press(page, 'error, with an Error');
  await expect
    .poll(async () => (await backend.logs()).map((r) => r.level).sort())
    .toEqual(['error', 'warn']);

  // Tracked after the error, so a mirror would have arrived by now.
  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  const events = await backend.rumUntil(
    (e) => named(e, 'lab_button_clicked').length > 0
  );
  expect(events.map((e) => e.type)).not.toContain(
    'com.amazon.rum.js_error_event'
  );
});

test('redaction: a value transform, a length cap, and no stacks', async ({
  page,
  backend
}) => {
  await openLab(page, 'logging', {
    redaction: {
      extraValueTransforms: ['mask-order-ids'],
      maxStringLength: 12,
      includeStack: false
    }
  });
  await press(page, 'error, with an Error');
  const record = await onlyLog(backend);
  expect(record.metadata).toEqual({ orderId: 'A-****' });
  // Twelve characters kept, then the ellipsis.
  expect(record.message).toBe('Saving the o…');
  expect(record.error!.message).toBe('Connection r…');
  expect(record.error!.stack).toBeUndefined();
});

test('redaction: extra key and value patterns', async ({ page, backend }) => {
  await openLab(page, 'logging', {
    redaction: {
      extraKeyPatterns: ['^orderId$'],
      extraValuePatterns: ['Connection \\w+']
    }
  });
  await press(page, 'error, with an Error');
  const record = await onlyLog(backend);
  expect(record.metadata).toEqual({ orderId: '[redacted]' });
  expect(record.error!.message).not.toContain('Connection reset');
});

test('redaction: URL queries kept when stripUrlQuery is off', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios', { redaction: { stripUrlQuery: false } });
  await sessionStarted(page);
  await press(page, 'Request that fails (500)');
  const events = await backend.rumUntil(
    (e) => named(e, 'lab-http-error').length > 0
  );
  expect(named(events, 'lab-http-error')[0].details.error.message).toContain(
    '?status=500'
  );
});

test('redact: false for logging stops its value scan only; BI still scans, and key names always redact', async ({
  page,
  backend
}) => {
  await openLab(page, 'privacy', { logging: { redact: false } });
  await sessionStarted(page);
  await press(page, 'As BI metadata');
  await press(page, 'In a log message');

  const record = await onlyLog(backend);
  expect(record.message).toContain('anna.smith@example.com');
  expect(record.metadata!.password).toBe('[redacted]');

  const events = await backend.rumUntil(
    (e) => named(e, 'lab_privacy_checked').length > 0
  );
  expect(JSON.stringify(named(events, 'lab_privacy_checked'))).not.toContain(
    'anna.smith@example.com'
  );
});

test('Settings sets the startup options, and applying them reloads with them', async ({
  page
}) => {
  await openLab(page, 'settings/delivery');
  await choose(page, 'Destination', 'noop');
  await choose(page, 'Broadcast channel', 'shared');
  await toggle(page, 'Telemetry');
  await settingsSection(page, 'Event Inspector');
  await choose(page, 'Availability', 'no shortcut');

  // Nothing changes until applied.
  expect(new URL(page.url()).searchParams.get('destination')).toBeNull();

  await press(page, 'Apply and reload');
  await expect(page).toHaveURL(/destination=noop/);

  const params = new URL(page.url()).searchParams;
  expect(params.get('destination')).toBe('noop');
  expect(params.get('channel')).toBe('shared');
  expect(params.get('inspector')).toBe('noshortcut');
  expect(params.get('telemetry')).toBe('off');
  const header = page.locator('.lab-header');
  await expect(header).toContainText('destination: noop');
  await expect(header).toContainText('telemetry: off');
  await expect(header).toContainText('channel: shared');
});

test("every area's settings are controls in its section, and apply together as set", async ({
  page
}) => {
  await openLab(page, 'settings/app-identity');
  await fill(page, 'Event namespace', 'acme');
  await settingsSection(page, 'Scenarios');
  await fill(page, 'Default timeout', '12345');
  await fill(page, 'Step limit', '7');
  await fill(page, 'Mark cleanup fallback', '999');
  await toggle(page, 'Redact scenario payloads');
  await settingsSection(page, 'Logging');
  await choose(page, 'Minimum level', 'warn');
  await toggle(page, 'Mirror errors to RUM');
  await toggle(page, 'Redact log values');
  await settingsSection(page, 'BI events');
  await fill(page, 'BI dedup keys kept', '77');
  await toggle(page, 'Redact BI payloads');
  await settingsSection(page, 'Privacy & redaction');
  await fill(page, 'Longest string', '321');
  await fill(page, 'Most keys', '9');
  await fill(page, 'Longest stack', '456');
  await toggle(page, 'Include stacks');
  await toggle(page, 'Strip URL queries');
  await settingsSection(page, 'Event Inspector');
  await fill(page, 'Events kept per kind', '25');
  await fill(page, 'Payload characters shown', '1234');
  await fill(page, 'Keep events from before opening', '5');
  await settingsSection(page, 'Delivery');
  await toggle(page, 'Batch logs');

  // Each control writes into the overlay, which shows it.
  const overlay = await json(page);
  await expect(overlay).toHaveValue(/"eventNamespace": "acme"/);
  await expect(overlay).toHaveValue(/"minLevel": "warn"/);
  await expect(overlay).toHaveValue(/"captureBeforeOpen": 5/);
  await expect(overlay).toHaveValue(/"logBatching": true/);

  await applyAndReload(page);

  const readout = await effective(page);
  for (const line of [
    '"eventNamespace": "acme"',
    '"defaultTimeoutMs": 12345',
    '"maxSteps": 7',
    '"markCleanupFallbackMs": 999',
    '"minLevel": "warn"',
    '"mirrorErrorsToRum": false',
    '"dedupMaxKeys": 77',
    '"maxStringLength": 321',
    '"maxKeys": 9',
    '"maxStackLength": 456',
    '"includeStack": false',
    '"stripUrlQuery": false',
    '"maxEventsPerSection": 25',
    '"maxPayloadCharsInView": 1234',
    '"captureBeforeOpen": 5'
  ]) {
    await expect(readout).toContainText(line);
  }
  // The three `redact` switches each turned their own concern's scrubbing off.
  const applied = await json(page);
  await expect(applied).toHaveValue(/"scenarios": \{[^}]*"redact": false/);
  await expect(applied).toHaveValue(/"logging": \{[^}]*"redact": false/);
  await expect(applied).toHaveValue(/"bi": \{[^}]*"redact": false/);
});

test('redaction lists are picked from, and written as lines of RegExp sources', async ({
  page
}) => {
  await openLab(page, 'settings/privacy');

  // The five value patterns start picked; ipv4 is left out, a transform added.
  const patterns = page.getByRole('combobox', {
    name: 'Value patterns scanned'
  });
  await patterns.press('ArrowDown');
  await page.getByRole('option', { name: /^ipv4/ }).click();
  await page.keyboard.press('Escape');
  await choose(page, 'Value transforms', 'mask-order-ids');
  await page
    .getByRole('textbox', { name: /^Extra key patterns/ })
    .fill('^acct_\nsecret');
  await page
    .getByRole('textbox', { name: /^Extra value patterns/ })
    .fill('ORD-\\d+');

  const overlay = await json(page);
  await expect(overlay).toHaveValue(/"scanValuePatterns": \[[^\]]*"email"/);
  await expect(overlay).not.toHaveValue(/"ipv4"/);
  await expect(overlay).toHaveValue(
    /"extraValueTransforms": \[\s*"mask-order-ids"/
  );
  await expect(overlay).toHaveValue(
    /"extraKeyPatterns": \[\s*"\^acct_",\s*"secret"/
  );
  await expect(overlay).toHaveValue(/"extraValuePatterns": \[\s*"ORD-\\\\d\+"/);

  await applyAndReload(page);

  const readout = await effective(page);
  await expect(readout).toContainText('"email"');
  await expect(readout).not.toContainText('"ipv4"');
  await expect(readout).toContainText('ƒ mask-order-ids');
  await expect(readout).toContainText('/^acct_/i');
  // The readout is JSON: the backslash of `\d` shows doubled.
  await expect(readout).toContainText('/ORD-\\\\d+/');
});

test('loggers each have a level, added and removed one at a time', async ({
  page
}) => {
  await openLab(page, 'settings/logging');
  // The lab starts with one: noisy, at warn.
  await expect(page.getByText('noisy', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Remove logger noisy' }).click();
  await fill(page, 'Logger name', 'orders');
  await choose(page, 'Level for a new logger', 'error');
  await press(page, 'Add logger');
  await expect(
    page.getByRole('button', { name: 'Remove logger orders' })
  ).toBeVisible();
  await expect(await json(page)).toHaveValue(
    /"levels": \{\s*"orders": "error"\s*\}/
  );

  await applyAndReload(page);
  const readout = await effective(page);
  await expect(readout).toContainText('"orders": "error"');
  await expect(readout).not.toContainText('"noisy"');
});

test("the Event Inspector's shortcuts are listed, removed and added", async ({
  page
}) => {
  await openLab(page, 'settings/event-inspector');
  await expect(
    page.getByRole('button', { name: 'Remove shortcut Shift+E+I' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Remove shortcut Shift+E+I' }).click();
  await fill(page, 'Key (KeyboardEvent.code)', 'F9');
  await press(page, 'Add shortcut');
  await expect(await json(page)).toHaveValue(
    /"shortcuts": \[\s*\{\s*"code": "F9"\s*\}\s*\]/
  );

  await applyAndReload(page);
  const inspector = page.locator('uwt-inspector');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyI');
  await page.keyboard.up('Shift');
  await expect(inspector).toHaveCount(0);
  await page.keyboard.press('F9');
  await expect(inspector).toBeVisible();
});

for (const { os, userAgent, ctrl, all } of [
  {
    os: 'macOS',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    ctrl: 'Control',
    all: ['Control', 'Option', 'Shift', 'Command']
  },
  {
    os: 'Windows',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    ctrl: 'Ctrl',
    all: ['Ctrl', 'Alt', 'Shift', 'Windows']
  },
  {
    os: 'Linux',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    ctrl: 'Ctrl',
    all: ['Ctrl', 'Alt', 'Shift', 'Super']
  }
]) {
  test.describe(`on ${os}`, () => {
    test.use({ userAgent });

    test("a shortcut's keys have the names on the keyboard, and one is set by its letter", async ({
      page
    }) => {
      await openLab(page, 'settings/event-inspector');
      await expect(page.locator('lab-shortcuts cps-switch')).toHaveText(all);
      await page
        .getByRole('button', { name: 'Remove shortcut Shift+E+I' })
        .click();
      const add = page.getByRole('button', { name: 'Add shortcut' });

      // The whole shortcut in the key's field would never match: refused.
      await fill(page, 'Key (KeyboardEvent.code)', `${ctrl}+H`);
      await expect(sheet(page)).toContainText('One key only');
      await expect(add).toBeDisabled();

      await fill(page, 'Key (KeyboardEvent.code)', 'h');
      await expect(sheet(page)).not.toContainText('One key only');
      await toggle(page, ctrl);
      await add.click();
      await expect(
        page.getByRole('button', { name: `Remove shortcut ${ctrl}+H` })
      ).toBeVisible();
      await applyAndReload(page);

      await navigate(page, 'Event Inspector');
      const main = page.getByRole('main');
      await expect(main).toContainText(`Shortcut: ${ctrl}+H.`);
      await page.keyboard.press('Control+KeyH');
      await expect(page.locator('uwt-inspector')).toBeVisible();

      // The server, which renders the page first, may be on another system.
      await openLab(page, 'event-inspector', {
        inspector: {
          shortcuts: [
            { code: 'F9', ctrl: true, alt: true, shift: true, meta: true }
          ]
        }
      });
      await expect(main).toContainText(`Shortcut: ${all.join('+')}+F9.`);
    });
  });
}

test('a shortcut is added once', async ({ page }) => {
  await openLab(page, 'settings/event-inspector');
  const listed = page.locator('lab-shortcuts .lab-row__name');
  const add = page.getByRole('button', { name: 'Add shortcut' });
  const said = sheet(page).getByText('Already in the list.');

  // The default one, again.
  await fill(page, 'Key (KeyboardEvent.code)', 'i');
  await fill(page, 'Pressed just before', 'e');
  await expect(said).toHaveCount(0);
  await toggle(page, 'Shift');
  await expect(said).toBeVisible();
  await expect(add).toBeDisabled();

  // Without Shift it is a shortcut of its own, once.
  await toggle(page, 'Shift');
  await expect(said).toHaveCount(0);
  await add.click();
  await expect(listed).toHaveText(['Shift+E+I', 'E+I']);
  await fill(page, 'Key (KeyboardEvent.code)', 'KeyI');
  await fill(page, 'Pressed just before', 'KeyE');
  await expect(said).toBeVisible();
  await expect(add).toBeDisabled();
});

test("the Event Inspector's page says when no shortcut opens it", async ({
  page
}) => {
  await openLab(page, 'event-inspector');
  await expect(page.getByRole('main')).toContainText('Shortcut: Shift+E+I.');
  await openLab(page, 'event-inspector', { inspector: { shortcuts: [] } });
  await expect(page.getByRole('main')).toContainText('No keyboard shortcut');
  await openLab(page, 'event-inspector?inspector=noshortcut');
  await expect(page.getByRole('main')).toContainText('No keyboard shortcut');
});

test("the application's identity is set from the page", async ({ page }) => {
  await openLab(page, 'settings/app-identity');

  await fill(page, 'Application name', 'acme-shop');
  await fill(page, 'Environment', 'qa');
  await fill(page, 'Version', '2.3.4');
  await applyAndReload(page);

  const readout = await effective(page);
  await expect(readout).toContainText('"application": "acme-shop"');
  await expect(readout).toContainText('"environment": "qa"');
  await expect(readout).toContainText('"version": "2.3.4"');
});

test("the mock broker's app monitor settings are controls, and apply with the rest", async ({
  page,
  backend
}) => {
  await openLab(page, 'settings/app-monitor');
  const config = page.getByRole('textbox', {
    name: 'Laid over the app monitor config (JSON)'
  });

  await fill(page, 'Session sample rate', '0.5');
  await fill(page, 'Session event limit', '25');
  await fill(page, 'Dispatch interval', '500');
  await toggle(page, 'Allow cookies');
  await toggle(page, 'X-Ray tracing');
  await toggle(page, 'Automatic page view');
  await toggle(page, 'Record resource URLs');
  await page
    .getByRole('textbox', { name: /^Pages to exclude/ })
    .fill('^/admin');
  await page
    .getByRole('textbox', { name: /^Pages to include/ })
    .fill('^/shop\n^/cart');

  // Each control writes into the overlay, which shows it.
  await expect(config).toHaveValue(/"sessionSampleRate":0.5/);
  await expect(config).toHaveValue(
    /"pagesToInclude":\["\^\/shop","\^\/cart"\]/
  );
  // Nothing is set until applied.
  expect((await backend.state()).brokerConfig).toEqual({});

  await press(page, 'Apply and reload');
  await expect
    .poll(async () => (await backend.state()).brokerConfig)
    .toEqual({
      sessionSampleRate: 0.5,
      sessionEventLimit: 25,
      dispatchInterval: 500,
      allowCookies: false,
      enableXRay: true,
      disableAutoPageView: true,
      recordResourceUrl: false,
      pagesToExclude: ['^/admin'],
      pagesToInclude: ['^/shop', '^/cart']
    });
});

test('the broker controls start at what the broker answers with', async ({
  page
}) => {
  await openLab(page, 'settings/app-monitor');
  const { config } = await (await page.request.get('/rum/init')).json();

  const shown = async (label: string) =>
    page.locator('cps-input', { hasText: label }).locator('input').inputValue();
  expect(await shown('Session sample rate')).toBe(
    String(config.sessionSampleRate)
  );
  expect(await shown('Session event limit')).toBe(
    String(config.sessionEventLimit)
  );
  expect(await shown('Dispatch interval')).toBe(
    String(config.dispatchInterval)
  );
  // On, as the broker's answer has it.
  await expect(
    page.locator('cps-switch', { hasText: 'Allow cookies' }).locator('input')
  ).toBeChecked({ checked: config.allowCookies });
});

test('inspector settings: a custom shortcut, a smaller section, a smaller view', async ({
  page
}) => {
  await asPane(page);
  await openLab(page, 'event-inspector', {
    inspector: {
      maxEventsPerSection: 10,
      maxPayloadCharsInView: 1000,
      shortcuts: [{ code: 'F9' }]
    }
  });
  const inspector = page.locator('uwt-inspector');

  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyI');
  await page.keyboard.up('Shift');
  await expect(inspector).toHaveCount(0);

  await page.keyboard.press('F9');
  await expect(inspector).toBeVisible();

  await press(page, 'A burst of 600 BI events');
  await expect(inspector).toContainText('10 events · 590 oldest dropped');
  await expect(inspector.locator('cps-button-toggle')).toContainText('BI 10');

  await press(page, 'A 300,000-character payload');
  const timeline = page.locator('uwt-inspector-timeline');
  await timeline
    .locator('tbody tr', { hasText: 'lab_huge_payload' })
    .getByRole('button', { name: 'Expand row' })
    .click();
  await expect(timeline).toContainText(/showing the first 1,?000 characters/);
});

test('a pattern that is not a RegExp is left out with a warning, and the lab still starts', async ({
  page,
  backend
}) => {
  const warnings: string[] = [];
  page.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  await openLab(page, 'logging', {
    redaction: { extraKeyPatterns: ['(', '^orderId$'] }
  });
  await press(page, 'error, with an Error');
  expect((await onlyLog(backend)).metadata).toEqual({ orderId: '[redacted]' });
  expect(warnings).toContainEqual(
    expect.stringContaining('"(" isn\'t a RegExp')
  );
});

test('the start page keeps the startup options', async ({ page }) => {
  // Explore's, for a first visit (explore.spec has the Workbench's).
  await page.goto('/?destination=noop');
  await expect(page).toHaveURL(/\/explore\?destination=noop$/);
});

test('in-app links keep the startup options, and so does applying an overlay', async ({
  page
}) => {
  await openLab(page, 'bi?destination=noop');
  await navigate(page, 'Settings');
  expect(new URL(page.url()).searchParams.get('destination')).toBe('noop');
  await (await json(page)).fill('{ "bi": { "dedupWindowMs": 0 } }');
  expect(new URL(page.url()).searchParams.get('destination')).toBe('noop');
  await press(page, 'Apply and reload');

  await expect(page.locator('.lab-header')).toContainText('config: custom');
  await expect(page.locator('.lab-header')).toContainText('destination: noop');
  expect(new URL(page.url()).searchParams.get('destination')).toBe('noop');
});

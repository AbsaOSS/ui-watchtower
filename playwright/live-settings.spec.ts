import {
  expect,
  expectChanged,
  named,
  navigate,
  openLab,
  Page,
  press,
  RumEvent,
  sessionStarted,
  settingsSection,
  test
} from './lab';

/** Set on the page, and gone with it: whether it has been loaded again. */
const mark = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { __sameLoad: true });
  });
const expectSameLoad = async (page: Page) =>
  expect(await page.evaluate(() => '__sameLoad' in window)).toBe(true);

const toggle = (page: Page, label: string) =>
  page
    .locator('cps-switch', { hasText: label })
    .locator('label.cps-switch')
    .click();

/** Picks the option starting with `option` in the select labelled `label`. */
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).press('ArrowDown');
  const options = page.getByRole('option');
  await options.filter({ hasText: new RegExp(`^\\s*${option}`) }).click();
  // Closing, the list can't be opened again.
  await expect(options).toHaveCount(0);
}

const sent = (page: Page) => page.locator('.lab-sent__card');
const results = (page: Page) => page.locator('.lab-results__sent li');

test("Explore's switches apply at once: no reload, and what was sent stays", async ({
  page
}) => {
  await openLab(page, 'explore/feature-usage');
  await mark(page);
  await press(page, 'Double-click it');
  await expect(sent(page)).toHaveCount(1);

  await toggle(page, 'Count a repeat within 400 ms once');
  await expect(page).toHaveURL(/\?bi\.dedupWindowMs=0$/);
  await expectChanged(page, ['BI dedup window, ms: 0']);
  await press(page, 'Double-click it');
  await expect(sent(page)).toHaveCount(3);

  // And back: the address is clean again.
  await toggle(page, 'Count a repeat within 400 ms once');
  await expect(page).toHaveURL(/\/explore\/feature-usage$/);
  await expectChanged(page, []);
  await press(page, 'Double-click it');
  await expect(sent(page)).toHaveCount(4);
  await expectSameLoad(page);
});

test('RUM fails, is switched off, and works again, one after another on the same page', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/when-rum-fails');
  await mark(page);

  await press(page, 'RUM is switched off');
  await expect(page).toHaveURL(/\?rum\.mode=null$/);
  await expect(page.getByRole('main')).toContainText('RUM is off');
  await press(page, 'Check out');
  await expect(sent(page).first()).toContainText('not sent');

  await press(page, 'RUM works');
  await expect(page).toHaveURL(/\/explore\/when-rum-fails$/);
  await press(page, 'Check out');
  await expect(sent(page).first()).toContainText('✓ Received by RUM', {
    timeout: 15_000
  });
  // The earlier ones are still there, and never went out.
  const checkouts = sent(page).filter({ hasText: 'checkout' });
  await expect(checkouts).toHaveCount(2);
  await expect(checkouts.last()).toContainText('not sent');
  expect(named(await backend.rum(), 'checkout')).toHaveLength(1);
  await expectSameLoad(page);
});

test('several settings changed one after another in Settings all apply, without a reload or a question', async ({
  page
}) => {
  await openLab(page, 'bi');
  await press(page, 'Track a click');
  await mark(page);
  await openSettings(page, 'BI events');
  await page.getByRole('spinbutton', { name: /^BI dedup window/ }).fill('0');
  await settingsSection(page, 'Delivery');
  await choose(page, 'Destination', 'noop');
  await settingsSection(page, 'RUM broker');
  await choose(page, 'Answer /rum/init with', 'fail');
  await expect(
    page.getByRole('button', { name: /^(Apply|Discard)/ })
  ).toHaveCount(0);
  await expectChanged(page, [
    'BI dedup window, ms: 0',
    'Destination: noop',
    'Answer /rum/init with: fail'
  ]);

  await page.getByRole('button', { name: 'Back to BI events' }).click();
  const params = new URL(page.url()).searchParams;
  expect(Object.fromEntries(params)).toEqual({
    'bi.dedupWindowMs': '0',
    destination: 'noop',
    'rum.mode': 'fail'
  });
  await expect(page.getByRole('main')).toContainText(
    'Identical events are all sent, however close.'
  );
  await expect(page.locator('lab-results')).toContainText(
    'The destination is noop: nothing reaches RUM.'
  );
  // The result from before is still there.
  await expect(results(page)).toHaveCount(1);
  await expectSameLoad(page);
});

test('what is typed applies after a pause, once', async ({ page }) => {
  await openLab(page, 'settings/app-identity');
  const starts: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rum/init')) {
      starts.push(r.url());
    }
  });
  const name = page.getByRole('textbox', { name: /^Application name/ });
  await name.fill('');
  await name.pressSequentially('my-shop', { delay: 40 });
  await expect(page).toHaveURL(/identity\.application=my-shop/);
  await expect(name).toHaveValue('my-shop');
  await expect(name).toBeFocused();
  await expect.poll(() => starts.length).toBe(1);
});

test('a scenario goes on through a change; the next one starts with the new settings', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  const live = page.locator('lab-live-scenario');
  await press(live, 'Start scenario');
  await expect(live).toContainText('0 steps');
  await mark(page);

  // RUM starts again, and so do scenarios, under the one running.
  await openSettings(page, 'App identity');
  await page
    .getByRole('textbox', { name: /^Event namespace/ })
    .fill('com.shop');
  await expect(page).toHaveURL(/identity\.eventNamespace=com\.shop/);
  await page.getByRole('button', { name: 'Back to Scenarios' }).click();

  await expect(live).toContainText('running');
  await press(live, 'Complete');
  await expect(live).toContainText('Completed after');
  await press(live, 'Run again');
  await press(live, 'Complete');
  const checkouts = (events: RumEvent[]) =>
    events
      .filter((e) => e.details.scenarioName === 'checkout')
      .map((e) => `${e.type} ${e.details.status}`);
  const events = await backend.rumUntil((e) => checkouts(e).length > 1);
  expect(checkouts(events)).toEqual([
    'com.uwt.scenario success',
    'com.shop.scenario success'
  ]);
  await expectSameLoad(page);
});

test('the signed-in user stays signed in as RUM starts again, and through a reload', async ({
  page,
  backend
}) => {
  await openLab(page, 'identity');
  await sessionStarted(page);
  await press(page, 'Sign in as Anna');
  const header = page.locator('.lab-header');
  await expect(header).toContainText('Anna');

  await openSettings(page, 'App identity');
  await page.getByRole('textbox', { name: /^Version/ }).fill('2.0.0');
  await expect(page).toHaveURL(/identity\.version=2\.0\.0/);
  await expect(header).toContainText('Anna');

  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  const events = await backend.rumUntil(
    (e) => named(e, 'lab_button_clicked').length > 0
  );
  expect(named(events, 'lab_button_clicked')[0].details.userId).toBe(
    '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
  );

  await page.reload();
  await expect(header).toContainText('Anna');
});

test('an open Event Inspector keeps its events through changes', async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'ngx-ui-watchtower.eventInspector',
      JSON.stringify({ dock: 'right' })
    )
  );
  // With room for Settings' list of sections beside the pane.
  await page.setViewportSize({ width: 1800, height: 900 });
  await openLab(page, 'bi');
  await page.locator('.lab-header-button').click();
  await press(page, 'Track a click');
  const inspector = page.locator('uwt-inspector');
  await expect(inspector).toContainText('lab_button_clicked');

  await openSettings(page, 'Delivery');
  await choose(page, 'Destination', 'noop');
  await openSettings(page, 'Event Inspector');
  await page.getByRole('spinbutton', { name: /^Events kept/ }).fill('5');
  await choose(page, 'Availability', 'no shortcut');
  await expectChanged(page, [
    'Destination: noop',
    'Events kept per kind: 5',
    'Availability: noshortcut'
  ]);
  await expect(inspector).toContainText('lab_button_clicked');

  // Turned off, it goes at once.
  await choose(page, 'Availability', 'off');
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('.lab-header-button')).toHaveAccessibleName(
    /off\. Turn it on/
  );
  await choose(page, 'Availability', 'on');
  await page.locator('.lab-header-button').click();
  await expect(inspector).toBeVisible();
});

test('Back and Forward move between pages, and never undo a setting', async ({
  page
}) => {
  await openLab(page, 'bi');
  await navigate(page, 'Logging');
  await mark(page);
  await page.locator('.lab-nav').getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/explore\/feature-logs$/);
  await toggle(page, 'Send errors to RUM too');
  await expect(page).toHaveURL(/\?logging\.mirrorErrorsToRum=false$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/logging\?logging\.mirrorErrorsToRum=false$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/bi\?logging\.mirrorErrorsToRum=false$/);
  await expectChanged(page, ['Mirror errors to RUM: off']);
  await page.goForward();
  await page.goForward();
  await expect(page).toHaveURL(
    /\/explore\/feature-logs\?logging\.mirrorErrorsToRum=false$/
  );
  await expectSameLoad(page);
});

test('the workspace survives navigating and a reload', async ({ page }) => {
  await openLab(page, 'privacy');
  await page
    .getByRole('textbox', { name: 'Text to scrub' })
    .fill('Write to ben@example.com');
  await press(page, 'As BI metadata');
  await navigate(page, 'Scenarios');
  const live = page.locator('lab-live-scenario');
  await live.getByRole('textbox', { name: 'Name' }).first().fill('my-own');
  await press(live, 'Start scenario');
  await expect(live).toContainText('my-own');
  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  await expect(results(page)).toContainText(['✓ received'], {
    timeout: 15_000
  });

  const expectAll = async () => {
    await expect(results(page)).toContainText(['lab_button_clicked']);
    await expect(results(page)).toContainText(['✓ received']);
    await expect(
      page.getByRole('region', { name: 'Last result' })
    ).toContainText('lab_button_clicked');
    await navigate(page, 'Privacy');
    await expect(
      page.getByRole('textbox', { name: 'Text to scrub' })
    ).toHaveValue('Write to ben@example.com');
    await expect(results(page)).toContainText(['lab_privacy_checked']);
    await navigate(page, 'BI events');
  };
  await navigate(page, 'Logging');
  await navigate(page, 'BI events');
  await expectAll();

  await page.reload();
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expectAll();
  // The page took the running scenario with it, and its card says so.
  await navigate(page, 'Scenarios');
  await expect(live).toContainText('my-own');
  await expect(live).toContainText('Abandoned after');
  await expect(live.getByRole('button', { name: 'Run again' })).toBeVisible();
});

test("a link has every setting, the broker's too; another tab keeps its own", async ({
  page,
  context
}) => {
  await openLab(page, 'explore/when-rum-fails');
  await press(page, 'RUM is switched off');
  await openSettings(page, 'App monitor');
  await page
    .getByRole('spinbutton', { name: /^Session sample rate/ })
    .fill('0.5');
  await expect(page).toHaveURL(/broker\.sessionSampleRate=0\.5/);

  const other = await context.newPage();
  await openLab(other, 'bi');
  await expectChanged(other, []);
  const answer = other.waitForResponse(/\/rum\/init/);
  await other.goto(page.url());
  expect(await (await answer).json()).toMatchObject({ enabled: false });
  await expectChanged(other, [
    'Answer /rum/init with: null',
    'Session sample rate, 0 to 1: 0.5'
  ]);
  // A plain address is the lab's defaults, whatever this tab had before.
  await openLab(other, 'bi');
  await expectChanged(other, []);
});

test('after many changes RUM still records each request once', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/when-rum-fails');
  for (const answer of ['RUM is down', 'RUM works']) {
    await press(page, answer);
    await press(page, 'RUM is switched off');
  }
  await press(page, 'RUM works');
  await page.waitForTimeout(3000);
  const before = (await backend.rum()).length;
  await page.evaluate(() => fetch('/api/data?once=1').then(() => undefined));
  await page.waitForTimeout(4000);
  const requests = (await backend.rum())
    .slice(before)
    .filter((e) => JSON.stringify(e).includes('once=1'));
  expect(
    requests.filter((e) => e.type === 'com.amazon.rum.xray_trace_event')
  ).toHaveLength(1);
});

/** Opens Settings at a section, from the page or from another section. */
async function openSettings(page: Page, section: string): Promise<void> {
  if (!(await page.locator('.lab-sheet').count())) {
    await navigate(page, 'Settings');
  }
  await settingsSection(page, section);
}

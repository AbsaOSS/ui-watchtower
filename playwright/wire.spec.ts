import {
  expect,
  navigate,
  openLab,
  Page,
  press,
  reload,
  sessionStarted,
  settingsSection,
  test
} from './lab';

/**
 * Picks the option starting with `option` in the select labelled `label`,
 * opened from the keyboard: a click in a list's box can land on a chip's
 * Remove, wherever the fonts put the chips.
 */
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).press('ArrowDown');
  await page.getByRole('option', { name: new RegExp(`^${option}`) }).click();
}

test("Settings sets the mock broker: its answer, the telemetries and what is laid over the app monitor's config", async ({
  page
}) => {
  await openLab(page, 'settings/rum-broker');
  await choose(page, 'Answer /rum/init with', 'null —');
  await page
    .locator('cps-switch', { hasText: "The library's default" })
    .locator('label.cps-switch')
    .click();
  await choose(page, 'Telemetries', 'replay');
  await settingsSection(page, 'App monitor');
  const overlay = page.getByRole('textbox', {
    name: 'Laid over the app monitor config (JSON)'
  });
  await overlay.fill('{ "sessionSampleRate": 0 }');
  // Its answer, the telemetries and the sample rate.
  await expect(page.locator('.lab-changed')).toHaveText(/settings:\s+3\s*$/);
  // Applied, the text stays as typed, and so it does through a reload.
  await page.waitForTimeout(1000);
  await expect(overlay).toHaveValue('{ "sessionSampleRate": 0 }');
  await reload(page);
  await expect(overlay).toHaveValue('{ "sessionSampleRate": 0 }');

  // And the broker answers with them.
  await settingsSection(page, 'RUM broker');
  const answer = page.waitForResponse(/\/rum\/init/);
  await choose(page, 'Answer /rum/init with', 'ok —');
  expect((await (await answer).json()).config).toMatchObject({
    sessionSampleRate: 0,
    telemetries: ['errors', 'performance', 'http', 'replay']
  });
});

test('the mock backend keeps only what has the shape it stores', async ({
  page,
  request,
  backend
}) => {
  await request.post('/appmonitors/x', {
    data: { RumEvents: [{ id: 'no-type' }] }
  });
  await request.post('/api/logs', { data: ['not a record'] });
  expect(await backend.rum()).toEqual([]);
  expect(await backend.logs()).toEqual([]);

  // Every page still reads it.
  await openLab(page, 'wire');
  await expect(page.locator('.lab-status')).toContainText('batches: 0');
});

test("another site's page can't change the mock backend", async ({
  request,
  backend
}) => {
  await request.post('/api/logs', {
    data: [{ level: 'warn', message: 'Still here' }]
  });
  const res = await request.post('/__lab/reset', {
    headers: { Origin: 'https://elsewhere.example' }
  });

  expect(res.status()).toBe(403);
  expect(await backend.logs()).toHaveLength(1);
});

test("a link can't have RUM send to another endpoint", async ({ page }) => {
  const answer = page.waitForResponse(/\/rum\/init/);
  await openLab(page, 'bi', {
    broker: { endpoint: 'https://elsewhere.example' }
  });
  expect((await (await answer).json()).config.endpoint).toBe(
    new URL(page.url()).origin
  );
});

test('a broker overlay that is not JSON says so, and sets nothing', async ({
  page
}) => {
  await openLab(page, 'settings/app-monitor');
  await page
    .getByRole('textbox', { name: 'Laid over the app monitor config (JSON)' })
    .fill('[1, 2]');
  await expect(page.locator('lab-settings-page')).toContainText(
    'Not applied. Not a JSON object.'
  );
  // Past the pause in which what is typed applies.
  await page.waitForTimeout(600);
  await expect(page.locator('.lab-changed')).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('');
});

test("the tables show what arrived, RUM's own events on request, until a confirmed Reset empties them", async ({
  page,
  backend
}) => {
  await openLab(page, 'wire');
  await sessionStarted(page);
  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  await navigate(page, 'Logging');
  await press(page, 'warn');
  await navigate(page, 'On the wire');
  const rumTable = page.locator('.lab-card', { hasText: 'RUM events (' });
  const logTable = page.locator('.lab-card', { hasText: 'Log records (' });

  await expect(rumTable).toContainText('lab_button_clicked');
  await expect(rumTable).not.toContainText('com.amazon.rum.page_view_event');
  await expect(logTable).toContainText('A lab warning');

  // The filter sits with the table it filters.
  const libraryOnly = rumTable.locator('cps-switch', {
    hasText: 'Library events only'
  });
  await libraryOnly.click();
  await expect(rumTable).toContainText('com.amazon.rum.page_view_event');
  await libraryOnly.click();

  // Asked first; declined, nothing goes.
  let asked = '';
  page.once('dialog', (dialog) => {
    asked = dialog.message();
    return dialog.dismiss();
  });
  await press(page, 'Reset the mock backend');
  await expect.poll(() => asked).toContain('Empty the mock backend?');
  expect((await backend.logs()).length).toBeGreaterThan(0);

  // RUM's own events can still arrive after it; the library's can't.
  page.once('dialog', (dialog) => dialog.accept());
  await press(page, 'Reset the mock backend');
  await expect(page.getByRole('status')).toContainText(
    'Reset: the mock backend is empty.'
  );
  await expect(rumTable.locator('h2')).toHaveText('RUM events (0)');
  await expect(logTable.locator('h2')).toHaveText('Log records (0)');
  expect(await backend.logs()).toEqual([]);
});

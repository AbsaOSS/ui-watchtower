import { expect, openLab, Page, press, test } from './lab';

/** The header's count of settings other than the lab's defaults. */
const changed = (page: Page) =>
  page.locator('.lab-header').getByRole('link', { name: /^Changed settings/ });
const list = (page: Page) =>
  page.locator('lab-settings-overview .lab-card', {
    has: page.getByRole('heading', {
      name: "Different from the lab's defaults"
    })
  });
const heading = (page: Page) =>
  page.getByRole('heading', { name: "Different from the lab's defaults" });
const gear = (page: Page) =>
  page
    .locator('.lab-header')
    .getByRole('button', { name: 'Settings', exact: true });
const tooltip = (page: Page) => page.getByRole('tooltip');

test('the header counts the changed settings on every page, as many as Settings lists', async ({
  page,
  backend
}) => {
  const PAGES = ['explore', 'explore/feature-usage', 'bi', 'wire', 'settings'];
  for (const path of PAGES) {
    await openLab(page, path);
    await expect(changed(page), path).toHaveCount(0);
  }
  // Set, but to what it is by default.
  await openLab(page, 'bi?bi.dedupWindowMs=400');
  await expect(changed(page)).toHaveCount(0);

  await backend.setBrokerMode('null');
  await backend.setTelemetries(['errors']);
  await page.evaluate(() => localStorage.setItem('debugBI', 'true'));
  for (const path of PAGES) {
    await openLab(page, `${path}?destination=noop&logging.minLevel=warn`);
    await expect(changed(page), path).toHaveText(
      /^\s*Changed settings:\s+5\s*$/
    );
  }
  await expect(list(page).getByRole('listitem')).toHaveCount(5);
});

test('a setting changed in another tab is counted here too, without moving the page', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/when-rum-fails');
  const top = async () =>
    (await page.getByRole('main').locator('h1').boundingBox())!.y;
  const before = await top();
  await backend.setBrokerMode('fail');
  await expect(changed(page)).toHaveText(/1\s*$/);
  expect(await top()).toBe(before);
});

test('the count names the changed settings, on hover and on keyboard focus', async ({
  page
}) => {
  await openLab(page, 'explore?destination=noop&logging.minLevel=warn', {
    scenarios: { enabled: false },
    redaction: { extraKeyPatterns: ['<b>x</b>'] }
  });
  await changed(page).hover();
  for (const text of [
    'Destination: noop',
    'Scenarios: off',
    'Minimum level: warn',
    // As it is, not as markup.
    ': <b>x</b>'
  ]) {
    await expect(tooltip(page)).toContainText(text);
  }
  await page.mouse.move(700, 600);
  await expect(tooltip(page)).toHaveCount(0);

  // Not with Tab, which skips links in Safari on a Mac, unless set otherwise.
  await page.keyboard.press('Shift');
  await changed(page).focus();
  await expect(tooltip(page)).toContainText('Destination: noop');
  await expect(changed(page)).toHaveAccessibleDescription(/Destination: noop/);
});

test('the count leads to the list, and closing Settings leads back to it', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  for (const path of ['explore', 'bi']) {
    await openLab(page, `${path}?destination=noop`);
    await changed(page).click();
    await expect(page).toHaveURL(/\/settings\?destination=noop#modified$/);
    await expect(heading(page)).toBeFocused();
    await expect(list(page)).toContainText('rum → noop');
    // In a short window too.
    await expect(list(page).getByRole('listitem')).toBeInViewport();
    // With the pointer still on the link.
    await expect(tooltip(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(new RegExp(`/${path}\\?destination=noop$`));
    await expect(changed(page)).toBeFocused();
  }

  // From within Settings too, which it doesn't close.
  await gear(page).click();
  await expect(page).toHaveURL(/\/settings\/bi-events\?/);
  await changed(page).click();
  await expect(heading(page)).toBeFocused();
});

test('with everything back to its default the count is gone, and the focus goes to the gear', async ({
  page
}) => {
  await openLab(page, 'bi?destination=noop');
  await changed(page).click();
  await press(page, "Reset all to the lab's defaults");
  await press(page, 'Apply and reload');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(changed(page)).toHaveCount(0);
  // Settings is ready a moment after the header, and takes the focus then.
  await expect(page.locator('.lab-sheet__title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/bi$/);
  await expect(gear(page)).toBeFocused();
});

test('on a phone the count is shorter to see, and the same to hear', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ['explore', 'bi']) {
    await openLab(page, `${path}?destination=noop`);
    // Chromium reads a space where the text not shown is.
    await expect(changed(page)).toHaveAccessibleName(/^Changed settings ?: 1$/);
    const { width } = (await changed(page).boundingBox())!;
    expect(width).toBeLessThan(120);
    // The Event Inspector's button is its icon, in either area.
    const button = page.locator('.lab-header-button');
    await expect(button).toHaveAccessibleName('Event Inspector');
    await expect(button.locator('.lab-header-button__name')).toBeHidden();
  }
});

test("the Workbench's Results say why nothing reaches RUM", async ({
  page,
  backend
}) => {
  const results = page.locator('lab-results');
  await openLab(page, 'bi');
  await press(page, 'Track a click');
  await expect(results).toContainText('✓ received', { timeout: 15_000 });
  await expect(results.locator('lab-stopped')).toHaveText('');

  await openLab(page, 'bi?destination=noop');
  await expect(results).toContainText(
    'The destination is noop: nothing reaches RUM.'
  );
  await results.getByRole('link', { name: 'Change (Destination' }).click();
  await expect(page).toHaveURL(/#start\.destination$/);

  await backend.setBrokerMode('null');
  await openLab(page, 'scenarios');
  await expect(results).toContainText('RUM is off for this page load.', {
    timeout: 15_000
  });
  await expect(
    results.getByRole('link', { name: 'Change (Answer /rum/init with' })
  ).toBeVisible();
});

test('the Overview says when this load still runs with an earlier answer of the broker', async ({
  page,
  backend
}) => {
  await backend.setBrokerMode('null');
  await openLab(page, 'settings');
  await expect(list(page)).toContainText('ok → null');
  await expect(list(page)).not.toContainText('this load runs with');

  await backend.setBrokerMode('ok');
  await expect(list(page)).toContainText(
    'RUM broker › Answer /rum/init with: this load runs with null, the next one with ok.'
  );
  await expect(list(page)).not.toContainText('Nothing:');
  await expect(changed(page)).toHaveCount(0);

  await page.reload();
  await expect(list(page)).toContainText('Nothing:');
});

import {
  expect,
  navigate,
  openLab,
  press,
  RumEvent,
  sessionStarted,
  test
} from './lab';

const ANNA = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const BEN = '9b2d1c6e-7a53-4d0e-8f3b-2c1a5e6d7f80';

const tracked = (events: RumEvent[]) =>
  events.filter((e) => e.details.eventName === 'lab_button_clicked');

test.beforeEach(async ({ page }) => {
  await openLab(page, 'identity');
  await sessionStarted(page);
  await press(page, 'Sign in as Anna');
  await expect(page.locator('.lab-status')).toContainText(ANNA);
});

test('after signing in, events carry the user and signedIn: true', async ({
  page,
  backend
}) => {
  await navigate(page, 'BI events');
  await press(page, 'Track a click');

  const events = await backend.rumUntil((e) => tracked(e).length > 0);
  expect(tracked(events)[0].user.userId).toBe(ANNA);
  expect(tracked(events)[0].metadata.signedIn).toBe(true);
  await expect(page.locator('.lab-header')).toContainText('Anna');
});

test('signing in as someone else moves the next events to them', async ({
  page,
  backend
}) => {
  await press(page, 'Sign in as Ben');
  await expect(page.locator('.lab-status')).toContainText(BEN);

  await navigate(page, 'BI events');
  await press(page, 'Track a click');
  const events = await backend.rumUntil((e) => tracked(e).length > 0);
  expect(tracked(events)[0].user.userId).toBe(BEN);
});

for (const signOut of ['Sign out (undefined)', "Sign out ('')"]) {
  test(`${signOut}: a new session, and events no longer carry the user`, async ({
    page,
    backend
  }) => {
    const before = await sessionStarted(page);
    await press(page, signOut);
    await expect(page.locator('.lab-status')).not.toContainText(ANNA);
    await expect(page.locator('.lab-status')).not.toContainText(before);
    await expect(page.locator('.lab-header')).toContainText('Signed out');

    // Signing out again, with nobody signed in, changes nothing.
    const after = await sessionStarted(page);
    await press(page, signOut);
    await page.waitForTimeout(1500);
    await expect(page.locator('.lab-status')).toContainText(after);

    await navigate(page, 'BI events');
    await press(page, 'Track a click');
    const events = await backend.rumUntil((e) => tracked(e).length > 0);
    expect(tracked(events)[0].user.userId).not.toBe(ANNA);
    expect(tracked(events)[0].metadata.signedIn).toBe(false);
  });
}

test('the header says who is signed in, and signs others in and out, without leaving the page', async ({
  page,
  backend
}) => {
  await navigate(page, 'BI events');
  const user = page.locator('.lab-header .lab-user');
  const items = page.getByRole('menuitem');
  await expect(user).toHaveText('Anna');
  await expect(user).toHaveAccessibleName('Signed in as Anna');

  await user.click();
  await expect(user).toHaveAttribute('aria-expanded', 'true');
  await expect(items).toHaveText([
    'Sign in as Ben',
    'Sign out',
    'More on Identity'
  ]);
  await items.getByText('Sign in as Ben').click();
  await expect(user).toHaveText('Ben');
  await expect(user).toHaveAttribute('aria-expanded', 'false');
  await press(page, 'Track a click');
  const events = await backend.rumUntil((e) => tracked(e).length > 0);
  expect(tracked(events)[0].user.userId).toBe(BEN);

  await user.click();
  await items.getByText('Sign out').click();
  await expect(user).toHaveText('Signed out');
  await expect(page.locator('.lab-status')).not.toContainText(BEN);
  await expect(page.getByRole('main').locator('h1')).toHaveText('BI events');

  // Over Settings too; and from the keyboard. While the menu closes, it
  // can't be opened again.
  await expect(items).toHaveCount(0);
  await navigate(page, 'Settings');
  await user.focus();
  await page.keyboard.press('Enter');
  await expect(items).toHaveText([
    'Sign in as Anna',
    'Sign in as Ben',
    'More on Identity'
  ]);
  // Fully open: before that, Escape closes it but loses the focus.
  await expect(items.first()).toBeFocused();
  await expect(page.locator('.cps-menu-container')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(user).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(user).toHaveText('Anna');
  await expect(page.getByRole('main').locator('h1').first()).toHaveText(
    'BI events'
  );
});

test("on the narrowest phone, the Workbench's header still signs in and out, and opens the Event Inspector", async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const user = page.locator('.lab-header .lab-user');
  await expect(user).toBeInViewport({ ratio: 1 });
  await user.click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(user).toHaveAccessibleName('Signed out');

  const inspector = page
    .locator('.lab-header')
    .getByRole('button', { name: 'Event Inspector' });
  await expect(inspector).toBeInViewport({ ratio: 1 });
  await inspector.click();
  await expect(page.locator('uwt-inspector')).toBeVisible();
});

test("the header's menu leads to Identity, keeping the settings in the address", async ({
  page
}) => {
  const user = page.locator('.lab-header .lab-user');
  const more = page.getByRole('menuitem', { name: 'More on Identity' });
  await openLab(page, 'explore', { scenarios: { maxSteps: 7 } });
  await user.click();
  await more.click();
  await expect(page.getByRole('main').locator('h1')).toHaveText('Identity');
  expect(new URL(page.url()).search).toBe('?scenarios.maxSteps=7');

  // Already there, it isn't offered.
  await user.click();
  await expect(
    page.getByRole('menuitem', { name: 'Sign in as Anna' })
  ).toBeVisible();
  await expect(more).toHaveCount(0);
});

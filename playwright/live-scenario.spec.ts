import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  Locator,
  named,
  navigate,
  openLab,
  Page,
  press,
  RumEvent,
  showKind,
  test
} from './lab';

const card = (page: Page) => page.locator('lab-live-scenario');
const timeline = (page: Page) => page.locator('lab-live-timeline');
/** The card of one of the steps, by its place on the line. */
const step = (page: Page, index: number) =>
  timeline(page).locator('.lab-timeline__card').nth(index);
const end = (page: Page, how: string) =>
  press(page.getByRole('group', { name: 'End the scenario' }), how);

/** Not the toggle's options, whose radios are named alike. */
async function fill(where: Locator, label: string, text: string) {
  await where
    .getByLabel(label, { exact: true })
    .and(where.locator('input:not([type="radio"])'))
    .fill(text);
}

async function choose(page: Page, label: string, option: string) {
  await card(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}

/** What the box beside the line adds: a step, repeated work or data. */
async function adding(page: Page, kind: string) {
  await card(page)
    .locator('cps-button-toggle label')
    .filter({ hasText: kind })
    .click();
}

/** Opens a step that nothing ends but the reader. */
async function openByHand(page: Page, name: string) {
  await choose(page, 'What it does', 'Nothing: I end it myself');
  // The name it suggests can come between selecting the old text and typing.
  await expect(async () => {
    await fill(card(page), 'Step name', name);
    await expect(
      card(page).getByRole('textbox', { name: 'Step name' })
    ).toHaveValue(name, { timeout: 500 });
  }).toPass();
  await press(page, 'Add step');
}

/** The names of a record's steps, without the library's own markers. */
const stepNames = (event: RumEvent) =>
  event.details.steps
    .map((s: { name: string }) => s.name)
    .filter((name: string) => !name.startsWith('scenario-'));

test('a scenario runs step by step: a record is inserted and read back, a step is ended by hand, and it completes as one event', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  await press(page, 'Start scenario');
  await expect(card(page).getByRole('heading')).toHaveText(
    /checkout\s+running/
  );

  await press(page, 'Add step');
  await expect(step(page, 0)).toContainText('POST /api/records in progress');
  await expect(step(page, 0)).toContainText('Stored as record 1');
  await expect(step(page, 0)).toContainText('success');

  await choose(page, 'What it does', 'Read the records');
  await press(page, 'Add step');
  await expect(step(page, 1)).toContainText('Read 1 record');

  await openByHand(page, 'review-cart');
  await fill(step(page, 2), 'Reason, optional', 'all-valid');
  await press(step(page, 2), 'End step');
  await expect(step(page, 2)).toContainText('success');
  await expect(card(page)).toContainText('3 steps, 0 events sent');

  await end(page, 'Complete');
  await expect(timeline(page)).toContainText(/Completed after \d+\.\d s/);
  await expect(card(page)).toContainText('3 steps, 1 event sent');

  const events = await backend.rumUntil((e) => named(e, 'checkout').length > 0);
  expect(named(events, 'checkout')).toHaveLength(1);
  const [record] = named(events, 'checkout');
  expect(record.details).toMatchObject({ status: 'success', stepCount: 3 });
  expect(stepNames(record)).toEqual([
    'insert-record',
    'read-records',
    'review-cart'
  ]);
  expect(record.details.steps[2]).toMatchObject({ metadata: { records: 1 } });
  expect(record.details.steps[3]).toMatchObject({ reason: 'all-valid' });
});

test('every option it can start with, repeated work, data and the details of how it ends are on the record', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  // One to be part of. Backdated within the page's life, or it is ignored.
  await press(page, 'Start a long one');
  await expect
    .poll(() => page.evaluate(() => performance.now()))
    .toBeGreaterThan(3000);
  await fill(card(page), 'Name', 'export-orders');
  await fill(card(page), 'Time limit, seconds', '60');
  await press(page, 'More options');
  await fill(card(page), 'Feature', 'orders');
  await fill(card(page), 'Operation', 'export');
  await fill(card(page), 'Route', '/orders/:id');
  await fill(card(page), 'Data', 'plan=pro, items=3');
  await fill(card(page), 'Began earlier, seconds', '2');
  await choose(page, 'Part of', 'lab-long, running');
  await press(page, 'Start scenario');
  // The start form, with a Data field of its own, has gone.
  await expect(timeline(page)).toBeVisible();

  await fill(card(page), 'Data', 'rows=7');
  await openByHand(page, 'validate');
  await fill(step(page, 0), 'Message, optional', 'Row 2 is invalid');
  await press(step(page, 0), 'Fail step');
  await expect(step(page, 0)).toContainText('failure');

  await adding(page, 'Repeated work');
  await fill(card(page), 'Calls', '3');
  await press(page, 'Run the calls');
  await expect(card(page)).toContainText('format-row: 3 calls');

  await adding(page, 'Data');
  await fill(card(page), 'Data', 'coupon=true');
  await press(page, 'Add data');
  await expect(card(page)).toContainText('coupon=true');

  await press(page, 'Add details to how it ends');
  await fill(card(page), 'Status code', '207');
  await fill(card(page), 'Reason', 'some-invalid');
  await fill(card(page), 'Message', 'One row was left out');
  await end(page, 'Incomplete');
  await expect(timeline(page)).toContainText('status code 207');

  const events = await backend.rumUntil(
    (e) => named(e, 'export-orders').length > 0
  );
  const { details } = named(events, 'export-orders')[0];
  expect(details).toMatchObject({
    status: 'incomplete',
    feature: 'orders',
    operation: 'export',
    route: '/orders/:id',
    metadata: { plan: 'pro', items: 3, coupon: true },
    aggregates: [{ name: 'format-row', callCount: 3 }],
    statusCode: 207,
    reason: 'some-invalid',
    message: 'One row was left out'
  });
  expect(details.delta).toBeGreaterThan(2000);
  expect(details.steps[1]).toMatchObject({
    name: 'validate',
    status: 'failure',
    metadata: { rows: 7 },
    error: { message: 'Row 2 is invalid' }
  });
  // The one it is part of: still running, so its id is on the page.
  await press(page, 'Look them up');
  await expect(page.getByRole('region', { name: 'Last result' })).toContainText(
    details.parentScenarioId
  );
});

test("with a step's event sent as it closes, the backend and the Event Inspector have it while the scenario runs, and Same scenario shows only that one's", async ({
  page,
  backend
}) => {
  // Beside the page, so both can be used.
  await page.addInitScript(() =>
    localStorage.setItem(
      'ngx-ui-watchtower.eventInspector',
      JSON.stringify({ dock: 'right' })
    )
  );
  await openLab(page, 'scenarios');
  await card(page).locator('label.cps-switch').click();
  await expect(page).toHaveURL(/scenarios\.emitLifecycleEvents=true/);

  await press(page, 'Event Inspector');
  const events = page.locator('uwt-inspector-timeline');
  await expect(events).toBeVisible();
  // One with the same name first: the filter is by id.
  await press(page, 'Start scenario');
  await openByHand(page, 'review-cart');
  await end(page, 'Cancel');
  await press(page, 'Run again');
  await openByHand(page, 'pay');
  await press(step(page, 0), 'End step');
  await expect(step(page, 0)).toContainText('Event sent');
  await expect(events).toContainText('checkout · pay');
  await backend.rumUntil((e) =>
    e.some(({ details }) => details.name === 'pay')
  );
  await expect(card(page).getByRole('heading')).toContainText('running');
  await end(page, 'Complete');

  await showKind(page, 'Scenarios');
  await expect(events).toContainText('checkout · review-cart');
  await events
    .getByRole('row')
    .filter({ hasText: 'checkout · pay' })
    .getByRole('button', { name: 'Expand row' })
    .click();
  await press(page.getByRole('group', { name: 'Filter by' }), 'Same scenario');
  await expect(events).not.toContainText('checkout · review-cart');
  // Its step and its record.
  await expect(events.getByRole('button', { name: /row$/ })).toHaveCount(2);
});

test('its time limit ends it as a timeout, with the line at its end; without one it goes on', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  await fill(card(page), 'Time limit, seconds', '2');
  await press(page, 'Start scenario');
  await openByHand(page, 'pay');
  await expect(timeline(page)).toContainText('Times out in 1 s');
  // Read inside the page: the last moments are too short for a round trip.
  const filled = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = 0;
        const line = new MutationObserver(() => {
          const row = document.querySelector('.lab-timeline__row--now');
          if (row) {
            last = Number(getComputedStyle(row).getPropertyValue('--at'));
          } else {
            line.disconnect();
            resolve(last);
          }
        });
        line.observe(document.querySelector('lab-live-timeline')!, {
          attributes: true,
          childList: true,
          subtree: true
        });
      })
  );
  expect(filled).toBeGreaterThan(85);
  await expect(timeline(page)).toContainText('Timed out after 2.0 s');
  await expect(step(page, 0)).toContainText('timeout');
  const events = await backend.rumUntil((e) => named(e, 'checkout').length > 0);
  expect(named(events, 'checkout')[0].details.status).toBe('timeout');

  await press(page, 'New scenario');
  await card(page).locator('cps-checkbox label').click();
  await press(page, 'Start scenario');
  await expect(timeline(page)).toContainText('No time limit');
  await expect(card(page).locator('.lab-live__clock')).toContainText(
    /0:03\s+so far/
  );
  await end(page, 'Cancel');
  await expect(timeline(page)).toContainText('Cancelled after');
});

test('a request that fails fails its step, and the scenario goes on', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  await press(page, 'Start scenario');
  await choose(page, 'What it does', 'Insert a record, and fail');
  await press(page, 'Add step');
  await expect(step(page, 0)).toContainText('The mock backend answered 500');
  await expect(step(page, 0)).toContainText('failure');
  await end(page, 'Complete');
  const events = await backend.rumUntil((e) => named(e, 'checkout').length > 0);
  const { details } = named(events, 'checkout')[0];
  expect(details.status).toBe('success');
  expect(details.steps[1]).toMatchObject({
    name: 'insert-record',
    status: 'failure',
    reason: 'backend-error',
    error: { name: 'HttpErrorResponse' }
  });
});

test('while a step waits for its request, no other can be added; ending the scenario cancels the request', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  await press(page, 'Start scenario');
  const cancelled = page.waitForEvent('requestfailed', (request) =>
    request.url().includes('/api/records')
  );
  await press(page, 'Add step');
  await expect(card(page)).toContainText('Waiting for insert-record to finish');
  await card(page).getByLabel('Step name').press('Enter');
  await expect(card(page)).toContainText('1 step,');

  await end(page, 'Cancel');
  await cancelled;
  await expect(step(page, 0)).toContainText('abandoned');
  const events = await backend.rumUntil((e) => named(e, 'checkout').length > 0);
  expect(named(events, 'checkout')[0].details).toMatchObject({
    status: 'abandoned',
    stepCount: 1
  });
});

test('it keeps running on another page, marked in the nav, and ends there too', async ({
  page
}) => {
  await openLab(page, 'scenarios');
  await fill(card(page), 'Time limit, seconds', '4');
  await press(page, 'Start scenario');
  await openByHand(page, 'pay');
  await navigate(page, 'Logging');
  const link = page
    .locator('.lab-nav')
    .getByRole('link', { name: 'Scenarios (one is running)' });
  await expect(link).toBeVisible();
  await navigate(page, 'Scenarios');
  await expect(card(page).getByRole('heading')).toContainText('running');
  await expect(step(page, 0)).toContainText('pay');

  await navigate(page, 'Logging');
  await expect(link).toHaveCount(0, { timeout: 6000 });
  await navigate(page, 'Scenarios');
  await expect(timeline(page)).toContainText('Timed out after 4.0 s');
  await expect(page.getByRole('region', { name: 'Last result' })).toContainText(
    '"status": "timeout"'
  );
});

test('toRecord() shows a running scenario; completing it sends it once', async ({
  page,
  backend
}) => {
  await openLab(page, 'scenarios');
  await press(page, 'Start scenario');
  await openByHand(page, 'fetch');
  const readout = page.getByRole('region', { name: 'The record so far' });
  await expect(readout).toContainText('"scenarioName": "checkout"');
  await expect(readout).toContainText('"name": "fetch"');
  const running = JSON.parse((await readout.textContent())!);
  expect(running.status).toBeUndefined();
  expect(running.steps.map((s: { name: string }) => s.name)).toContain('fetch');
  expect(named(await backend.rum(), 'checkout')).toHaveLength(0);

  await end(page, 'Complete');
  const events = await backend.rumUntil((e) => named(e, 'checkout').length > 0);
  expect(named(events, 'checkout')).toHaveLength(1);
  expect(named(events, 'checkout')[0].details).toMatchObject({
    status: 'success',
    stepCount: 1
  });
});

test('from the keyboard: Enter starts it and adds a step, and the focus moves on as controls go; a timeout never puts it on a button', async ({
  page
}) => {
  await openLab(page, 'scenarios');
  await card(page).getByLabel('Name', { exact: true }).press('Enter');
  const title = card(page).getByRole('heading');
  await expect(title).toBeFocused();
  await expect(card(page).getByRole('status')).toHaveText(
    'checkout is running.'
  );
  await card(page).getByLabel('Step name').press('Enter');
  await expect(card(page).getByRole('status')).toHaveText(
    'Step 1, insert-record: success.'
  );
  await card(page)
    .getByRole('button', { name: 'Complete', exact: true })
    .focus();
  await page.keyboard.press('Enter');
  await expect(
    card(page).getByRole('button', { name: 'Run again' })
  ).toBeFocused();

  await press(page, 'New scenario');
  await fill(card(page), 'Time limit, seconds', '1');
  await card(page).getByLabel('Name', { exact: true }).press('Enter');
  await card(page).getByLabel('Step name').focus();
  await expect(timeline(page)).toContainText('Timed out');
  await expect(title).toBeFocused();
});

for (const how of ['the keyboard', 'a click']) {
  test(`on a phone, ended by ${how}, Run again gets the focus and is not under the bars at the top`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openLab(page, 'scenarios');
    await press(page, 'Start scenario');
    await openByHand(page, 'pay');
    const fail = card(page).getByRole('button', { name: 'Fail', exact: true });
    // Its bar goes when it ends, and Run again comes higher up: from here,
    // that would be under the bars.
    await fail.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().top - 110)
    );
    await (how === 'a click' ? fail.click() : fail.press('Enter'));

    const again = card(page).getByRole('button', { name: 'Run again' });
    await expect(again).toBeFocused();
    const uncovered = () =>
      again.evaluate((el) => {
        const { left, top } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + 8, top + 4));
      });
    await expect.poll(uncovered).toBe(true);
  });
}

test('it needs a name and a time limit, and says so', async ({ page }) => {
  await openLab(page, 'scenarios');
  const start = page.getByRole('button', { name: 'Start scenario' });
  await fill(card(page), 'Time limit, seconds', '0');
  await expect(start).toBeDisabled();
  await expect(card(page).getByRole('alert')).toContainText('more than 0');
  await card(page).locator('cps-checkbox label').click();
  await expect(start).toBeEnabled();
  await fill(card(page), 'Name', ' ');
  await expect(card(page).getByRole('alert')).toContainText('needs a name');
});

test('running and ended: no WCAG 2.2 A or AA violations, and no wider than a phone', async ({
  page
}) => {
  await openLab(page, 'scenarios');
  const check = async () => {
    // From the top: wherever the clicks left the page, a control can be partly
    // under a bar, which scrolling solves but the target size rule reports.
    await page.evaluate(() => window.scrollTo(0, 0));
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes[0].target])).toEqual(
      []
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
  };
  await press(page, 'More options');
  await check();
  // 5 s or less left, from the start: the colours of its last seconds too.
  await fill(card(page), 'Time limit, seconds', '25');
  await press(page, 'Start scenario');
  await press(page, 'Add details to how it ends');
  await adding(page, 'Data');
  await press(page, 'Add data');
  await adding(page, 'Step');
  await openByHand(page, 'pay');
  await check();
  await page.setViewportSize({ width: 360, height: 740 });
  await check();
  await end(page, 'Fail');
  await check();
});

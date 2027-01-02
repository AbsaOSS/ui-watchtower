import { expect, openLab, Page, press, settingsSection, test } from './lab';

/** The page's own content, without the header and the nav. */
const main = (page: Page) => page.getByRole('main');

const sheet = (page: Page) => page.locator('.lab-sheet');

const back = (page: Page) =>
  sheet(page).getByRole('button', { name: /^Back to / });

/** Settings is open at this setting: shown, marked, and its control focused. */
async function expectShown(page: Page, setting: string): Promise<void> {
  await expect
    .poll(() => new URL(page.url()).hash, { timeout: 5000 })
    .toBe(`#${setting}`);
  const found = page.locator('.lab-field--found');
  await expect(found).toHaveAttribute('id', `setting-${setting}`);
  await expect(found.locator(':focus')).toHaveCount(1);
  await expect(found.locator(':focus')).toBeInViewport();
}

type Config = Record<string, object>;

/** Every link from a page to a setting: where it is, its name, and the setting. */
const LINKS: [string, Config, string, string][] = [
  ['event-inspector', {}, 'Change (Shortcuts', 'inspector.shortcuts'],
  [
    'event-inspector?inspector=noshortcut',
    {},
    'Add one (Shortcuts',
    'inspector.shortcuts'
  ],
  [
    'event-inspector?inspector=off',
    {},
    'Turn on (Availability',
    'start.inspector'
  ],
  [
    'event-inspector',
    {},
    'Change (Events kept per kind',
    'inspector.maxEventsPerSection'
  ],
  [
    'event-inspector',
    {},
    'Change (Payload characters shown',
    'inspector.maxPayloadCharsInView'
  ],
  ['bi', {}, 'Change (BI dedup window', 'bi.dedupWindowMs'],
  ['bi', {}, 'Set up (debugBI', 'debug.debugBI'],
  ['bi?telemetry=off', {}, 'Turn on telemetry', 'start.telemetry'],
  ['bi', { bi: { enabled: false } }, 'Turn on BI events', 'bi.enabled'],
  ['logging', {}, 'Change (Mirror errors to RUM', 'logging.mirrorErrorsToRum'],
  ['logging', {}, 'Change (Minimum level', 'logging.minLevel'],
  ['logging', {}, 'Change (Logger levels', 'logging.levels'],
  ['logging', {}, 'Set up (debugLogger', 'debug.debugLogger'],
  [
    'logging',
    { logging: { enabled: false } },
    'Turn on logging',
    'logging.enabled'
  ],
  [
    'privacy',
    {},
    'Change (Value patterns scanned',
    'redaction.scanValuePatterns'
  ],
  ['privacy', {}, 'Change (Strip URL queries', 'redaction.stripUrlQuery'],
  [
    'privacy',
    {},
    'Add a pattern (Extra value patterns',
    'redaction.extraValuePatterns'
  ],
  [
    'privacy',
    { bi: { redact: false } },
    'Turn on (Redact BI payloads',
    'bi.redact'
  ],
  ['lifecycle', {}, 'Change (Batch logs', 'lab.logBatching'],
  [
    'lifecycle?destination=noop',
    {},
    'Change (Destination',
    'start.destination'
  ],
  ['iframe', {}, 'Change the channel (Broadcast channel', 'start.channel'],
  [
    'web-fragment',
    {},
    'Change the channel (Broadcast channel',
    'start.channel'
  ],
  [
    'web-fragment',
    { scenarios: { enabled: false } },
    'Turn on scenarios',
    'scenarios.enabled'
  ],
  ['wire', {}, 'Change (Answer /rum/init with', 'rum.mode'],
  ['scenarios', {}, 'Change (Default timeout', 'scenarios.defaultTimeoutMs'],
  [
    'scenarios',
    {},
    'See it in Settings (Lifecycle step events',
    'scenarios.emitLifecycleEvents'
  ],
  ['scenarios', {}, 'Set up (debugScenario', 'debug.debugScenario'],
  [
    'scenarios',
    { scenarios: { enabled: false } },
    'Turn on scenarios',
    'scenarios.enabled'
  ],
  [
    'explore/feature-health',
    { scenarios: { enabled: false } },
    'Turn on scenarios',
    'scenarios.enabled'
  ],
  [
    'explore/feature-usage',
    {},
    'See it in Settings (BI dedup window',
    'bi.dedupWindowMs'
  ],
  [
    'explore/feature-usage?destination=noop',
    {},
    'Change (Destination',
    'start.destination'
  ],
  ['explore/feature-logs', {}, 'Change (Minimum level', 'logging.minLevel'],
  [
    'explore/feature-logs',
    {},
    'See it in Settings (Mirror errors to RUM',
    'logging.mirrorErrorsToRum'
  ],
  [
    'explore/personal-data',
    {},
    'Add a key (Extra key patterns',
    'redaction.extraKeyPatterns'
  ],
  [
    'explore/personal-data',
    {},
    'See it in Settings (Value patterns scanned',
    'redaction.scanValuePatterns'
  ],
  [
    'explore/when-rum-fails',
    {},
    'More answers (Answer /rum/init with',
    'rum.mode'
  ]
];

test('a page leads to each setting it shows, or that keeps something on it from working', async ({
  page
}) => {
  test.setTimeout(180_000);
  for (const [address, config, name, setting] of LINKS) {
    await test.step(`${address}: ${name}`, async () => {
      await openLab(page, address, config);
      const link = main(page).getByRole('link', { name }).first();
      await expect(link).toHaveAccessibleName(/, in Settings\)$/);
      await link.click();
      await expectShown(page, setting);
    });
  }
});

test('closing Settings goes back to the link that opened it, even after a change', async ({
  page
}) => {
  await openLab(page, 'bi');
  const link = main(page).getByRole('link', {
    name: 'Change (BI dedup window'
  });
  await link.click();
  await expectShown(page, 'bi.dedupWindowMs');
  await back(page).click();
  await expect(link).toBeFocused();

  await link.click();
  await expectShown(page, 'bi.dedupWindowMs');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('1000');
  // Another section on the way changes nothing.
  await settingsSection(page, 'Delivery');
  await back(page).click();
  await expect(main(page)).toContainText('within 1000 ms');
  await expect(link).toBeFocused();

  // One that is gone, as what it turned on is on: the Settings icon.
  await openLab(page, 'event-inspector?inspector=off');
  await main(page).getByRole('link', { name: 'Turn on (Availability' }).click();
  await expectShown(page, 'start.inspector');
  await page.getByRole('combobox', { name: 'Availability' }).press('ArrowDown');
  await page.getByRole('option', { name: /^no shortcut/ }).click();
  await back(page).click();
  await expect(main(page)).toContainText('No keyboard shortcut');
  await expect(
    page.locator('.lab-header').getByRole('button', { name: 'Event Inspector' })
  ).toBeFocused();
});

test('showing a setting scrolls its section only: the way back stays in sight in a short window', async ({
  page
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLab(page, 'settings/event-inspector');
  const top = async () => (await sheet(page).boundingBox())!.y;
  const before = await top();

  await openLab(page, 'settings/event-inspector#inspector.shortcuts');
  await expectShown(page, 'inspector.shortcuts');
  expect(await top()).toBe(before);

  await page.getByRole('combobox', { name: 'Find a setting' }).fill('phone');
  await page
    .getByRole('option')
    .filter({ hasText: 'Value patterns scanned' })
    .click();
  await expectShown(page, 'redaction.scanValuePatterns');
  expect(await top()).toBe(before);
  await expect(back(page)).toBeInViewport({ ratio: 1 });
});

test("with the Event Inspector off, the header's button leads to its setting, and its page's controls are off", async ({
  page
}) => {
  await openLab(page, 'event-inspector?inspector=off');
  await expect(main(page)).toContainText('turned off in this run');
  for (const dock of await main(page).getByRole('radio').all()) {
    await expect(dock).toBeDisabled();
  }

  const button = page
    .locator('.lab-header')
    .getByRole('button', { name: 'Event Inspector' });
  await expect(button).toHaveText('Event Inspector: off');
  await expect(button).toHaveAccessibleName(
    'Event Inspector: off. Turn it on, in Settings'
  );
  // It toggles nothing now.
  await expect(button).not.toHaveAttribute('aria-pressed');
  await button.click();
  await expectShown(page, 'start.inspector');
});

test("the Overview's lists lead to their very settings", async ({ page }) => {
  await openLab(page, 'settings', { scenarios: { maxSteps: 7 } });
  await main(page)
    .getByRole('link', { name: 'Scenarios › Step limit' })
    .click();
  await expectShown(page, 'scenarios.maxSteps');
});

test('BI events says how repeats are treated in this run', async ({ page }) => {
  await openLab(page, 'bi');
  await expect(main(page)).toContainText(
    'Identical events within 400 ms are collapsed into one.'
  );
  const readout = page.getByRole('region', { name: 'Last result' });
  await press(page, 'Fire twice at once');
  await expect(readout).toContainText('one event is sent');

  await openLab(page, 'bi', { bi: { dedupWindowMs: 0 } });
  await expect(main(page)).toContainText('Identical events are all sent');
  await press(page, 'Fire twice at once');
  await expect(readout).toContainText('two events are sent');
  // Two more, after the one from before.
  await expect(page.locator('.lab-results__sent li')).toHaveCount(3);
  await press(page, 'Track a click');
  await expect(readout).not.toContainText('no second event');

  await openLab(page, 'bi', { bi: { enabled: false } });
  await press(page, 'Fire twice at once');
  await expect(readout).toContainText('Nothing is sent');
});

test("Logging says each logger's level in this run, and what it drops", async ({
  page
}) => {
  const card = (name: string) =>
    main(page).locator('.lab-card', { hasText: `The ${name} logger` });

  await openLab(page, 'logging');
  await expect(main(page)).toContainText('Errors are also mirrored to RUM');
  await expect(card('lab')).toContainText('level is log: everything');
  await expect(card('noisy')).toContainText('level is warn: only warnings');

  await openLab(page, 'logging', {
    logging: { minLevel: 'error', levels: {}, mirrorErrorsToRum: false }
  });
  await expect(main(page)).toContainText("Errors aren't mirrored to RUM");
  await expect(card('lab')).toContainText('level is error: only errors');
  await expect(card('noisy')).toContainText('level is error: only errors');
  await press(card('noisy'), 'log (dropped)');
  await press(card('noisy'), 'warn (dropped)');
  await expect(page.locator('.lab-results__sent')).toHaveCount(0);

  await openLab(page, 'logging', { logging: { levels: { noisy: 'log' } } });
  await press(card('noisy'), 'log (written)');
  await press(card('noisy'), 'warn (written)');
  await expect(page.locator('.lab-results__sent li')).toHaveCount(2);

  // Off, no logger writes, whatever its level.
  await openLab(page, 'logging', { logging: { enabled: false } });
  await expect(main(page)).not.toContainText('everything is written');
  await expect(
    card('noisy').getByRole('button', { name: 'warn (dropped)' })
  ).toBeVisible();
});

test('Privacy says what is looked for in this run, and what is not', async ({
  page
}) => {
  await openLab(page, 'privacy');
  await expect(main(page)).toContainText(
    'none of them should appear as they are'
  );
  await expect(main(page)).toContainText(
    'email, creditCard, ssn, ipv4, phone.'
  );
  await expect(main(page)).toContainText("but not its URL's query");

  await openLab(page, 'privacy', {
    redaction: { scanValuePatterns: ['email'], stripUrlQuery: false },
    logging: { redact: false }
  });
  await expect(main(page)).not.toContainText('none of them should appear');
  await expect(main(page)).toContainText(
    'Not looked for in this run: creditCard, ssn, ipv4, phone.'
  );
  await expect(main(page)).toContainText('Redaction is off for logs');
  await expect(main(page)).toContainText("and its URL's query");
});

test('the pages of the embedded app say which channel it reports over', async ({
  page
}) => {
  for (const path of ['iframe', 'web-fragment']) {
    await openLab(page, path);
    await expect(main(page)).toContainText("over this tab's channel");
    await openLab(page, `${path}?channel=shared`);
    await expect(main(page)).toContainText('over the channel every tab shares');
  }
});

test("the Event Inspector's page says how much it keeps and shows", async ({
  page
}) => {
  await openLab(page, 'event-inspector', {
    inspector: { maxEventsPerSection: 10, maxPayloadCharsInView: 1000 }
  });
  await expect(main(page)).toContainText('the latest 10 events of each kind');
  await expect(main(page)).toContainText('longer than 1,000 characters');
});

test('Scenarios says when one times out in this run', async ({ page }) => {
  await openLab(page, 'scenarios');
  await expect(main(page)).toContainText(
    'With no limit of its own, a scenario times out after 30 s.'
  );
  await openLab(page, 'scenarios', { scenarios: { defaultTimeoutMs: 1500 } });
  await expect(main(page)).toContainText('a scenario times out after 1.5 s.');
  await openLab(page, 'scenarios', { scenarios: { defaultTimeoutMs: 0 } });
  await expect(main(page)).toContainText(
    'With no limit of its own, a scenario never times out.'
  );
});

test('past the step limit, a live scenario says which it is, and leads to it', async ({
  page
}) => {
  await openLab(page, 'scenarios', { scenarios: { maxSteps: 1 } });
  await press(page, 'Start scenario');
  for (const name of ['one', 'two']) {
    await page
      .locator('cps-input', { hasText: 'Step name' })
      .locator('input')
      .fill(name);
    await press(page, 'Add step');
    await expect(page.locator('.lab-live__about')).toContainText(
      name === 'one' ? '1 step,' : '2 steps,'
    );
  }
  await expect(page.locator('lab-live-scenario')).toContainText(
    'This scenario keeps 1 step (maxSteps)'
  );
  await main(page).getByRole('link', { name: 'Change (Step limit' }).click();
  await expectShown(page, 'scenarios.maxSteps');
});

test("Explore's words follow the settings of the run", async ({ page }) => {
  await openLab(page, 'explore/feature-usage');
  await expect(main(page)).toContainText('it is counted once');
  await openLab(page, 'explore/feature-usage', { bi: { dedupWindowMs: 0 } });
  await expect(main(page)).toContainText('both are counted');
  await expect(main(page)).not.toContainText('it is counted once');
  await openLab(page, 'explore/feature-usage', { bi: { dedupWindowMs: 1000 } });
  await expect(main(page)).toContainText('Count a repeat within 1000 ms once');

  await openLab(page, 'explore/personal-data');
  await expect(main(page)).toContainText(
    'emails and card or phone numbers by how they look'
  );
  await openLab(page, 'explore/personal-data', {
    redaction: { scanValuePatterns: ['email'] }
  });
  await expect(main(page)).toContainText('emails by how they look');
  await expect(main(page)).toContainText(
    'In this run it leaves card numbers and phone numbers as they are'
  );
  await openLab(page, 'explore/personal-data', {
    redaction: { scanValuePatterns: [] }
  });
  await expect(main(page)).toContainText(
    'it leaves emails, card numbers and phone numbers as they are'
  );

  await openLab(page, 'explore/feature-logs', {
    logging: { minLevel: 'error' }
  });
  await expect(main(page)).toContainText('level is error: only errors');
});

test("Explore says why nothing is sent, for the page's own kinds only", async ({
  page
}) => {
  const off = page.locator('lab-sent lab-off');
  await openLab(page, 'explore/feature-health', {
    scenarios: { enabled: false },
    logging: { enabled: false }
  });
  await expect(off).toContainText('Off in this run: scenarios.');
  // No use trying: every button here is about scenarios.
  await expect(page.locator('lab-sent')).not.toContainText('try one');
  await openLab(page, 'explore/feature-usage', {
    scenarios: { enabled: false }
  });
  await expect(off).toHaveText('');
  await expect(page.locator('lab-sent')).toContainText('try one');

  await openLab(page, 'explore/feature-usage?rum.mode=null');
  await expect(page.locator('lab-sent')).toContainText(
    'RUM is off in this run.',
    { timeout: 15_000 }
  );

  // Logs have a backend of their own, which it doesn't stop.
  await openLab(page, 'explore/feature-logs?destination=noop');
  await press(page, 'Something happened');
  await expect(page.locator('lab-sent')).toContainText(
    'Received by the log backend'
  );
  await expect(page.locator('lab-sent')).not.toContainText(
    'The destination is noop'
  );
});

test("links in the text have the lab's colour", async ({ page }) => {
  for (const path of ['bi', 'explore/feature-health']) {
    await openLab(page, path);
    for (const link of await page.locator('.lab-page p a').all()) {
      await expect(link).toHaveCSS('color', 'rgb(135, 10, 60)');
    }
  }
});

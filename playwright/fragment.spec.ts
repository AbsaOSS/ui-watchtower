import {
  expect,
  FrameLocator,
  Locator,
  named,
  openLab,
  Page,
  press,
  sessionStarted,
  test
} from './lab';

const CARLA = '5c8e2f14-1b7d-4a96-9e3c-8d2b7f4a6c10';

/** The same fragment build, composed into the shell two ways. */
const COMPOSITIONS: {
  name: string;
  path: string;
  /** The name it reports under. */
  application: string;
  fragment: (page: Page) => FrameLocator | Locator;
}[] = [
  {
    name: 'in a plain iframe',
    path: 'iframe',
    application: 'Iframe app',
    fragment: (page) => page.frameLocator('iframe.lab-fragment')
  },
  {
    name: 'as a Web Fragment',
    path: 'web-fragment',
    application: 'Web Fragment app',
    // Its page is in the <web-fragment>'s shadow root, which locators pierce.
    fragment: (page) => page.locator('web-fragment')
  }
];

for (const { name, path, application, fragment: locate } of COMPOSITIONS) {
  test(`the fragment ${name} sends through the shell: once, under its own name, in the shell's session`, async ({
    page,
    backend
  }) => {
    // The Event Inspector opens as a pane, beside the fragment rather than on it.
    await page.addInitScript(() =>
      localStorage.setItem(
        'ngx-ui-watchtower.eventInspector',
        JSON.stringify({ dock: 'right' })
      )
    );
    await openLab(page, path);
    await sessionStarted(page);
    const fragment = locate(page);
    await expect(fragment.locator('h1')).toHaveText('Embedded application');
    // Open first: the Event Inspector shows what arrives from then on.
    await page.locator('.lab-header-button').click();

    await press(fragment, 'Track a BI event');
    await press(fragment, 'Run a scenario');
    await press(fragment, 'Log a warning');

    const events = await backend.rumUntil(
      (e) =>
        named(e, 'fragment_button_clicked').length > 0 &&
        named(e, 'fragment-scenario').length > 0
    );
    const clicked = named(events, 'fragment_button_clicked');
    expect(clicked).toHaveLength(1);
    expect(clicked[0].details.application).toBe(application);
    expect(named(events, 'fragment-scenario')[0].details.status).toBe(
      'success'
    );
    await expect(fragment.locator('p').first()).toContainText(
      clicked[0].user.sessionId!.slice(0, 8)
    );

    await expect
      .poll(async () => (await backend.logs()).map((r) => r.application))
      .toContain(application);
    await press(fragment, 'Query its logs');
    await expect(fragment.locator('.lab-readout')).toContainText(
      /[1-9]\d* record\(s\), answered by the shell/
    );

    await expect(page.locator('uwt-inspector')).toContainText(
      `↪ ${application}`
    );

    // Its errors are mirrored to RUM by the shell, named for the fragment.
    await press(fragment, 'Log an error');
    await backend.rumUntil((e) =>
      e.some(
        (event) =>
          event.type === 'com.amazon.rum.js_error_event' &&
          JSON.stringify(event.details).includes(`[${application}] Error`)
      )
    );

    // Signing in or out in the fragment applies to the shell.
    await press(fragment, 'Sign in as Carla');
    await expect(page.locator('.lab-status')).toContainText(CARLA);
    await expect(page.locator('.lab-header .lab-user')).toHaveAccessibleName(
      'Signed in as Carla'
    );
    await press(fragment, 'Sign out');
    await expect(page.locator('.lab-status')).not.toContainText(CARLA);
  });

  test(`the fragment ${name} follows the shell's settings: its event namespace, and which features are off`, async ({
    page,
    backend
  }) => {
    await openLab(page, path, {
      identity: { eventNamespace: 'com.acme' },
      scenarios: { enabled: false },
      logging: { enabled: false }
    });
    await sessionStarted(page);
    const fragment = locate(page);
    const readout = fragment.locator('.lab-readout');

    await press(fragment, 'Run a scenario');
    await expect(readout).toContainText('Nothing sent');
    await press(fragment, 'Log an error');
    await expect(readout).toContainText('Nothing sent');
    await press(fragment, 'Track a BI event');
    await expect(readout).toContainText('sent to the shell');

    const events = await backend.rumUntil((e) =>
      e.some((event) => event.details.eventName === 'fragment_button_clicked')
    );
    const own = events.filter((e) => !e.type.startsWith('com.amazon.'));
    expect(own.map((e) => e.type)).toEqual(['com.acme.bi']);
    expect(await backend.logs()).toEqual([]);
  });

  test(`the fragment ${name}, closed with a scenario running while the page stays, still sends it and its last log`, async ({
    page,
    backend
  }) => {
    await openLab(page, path);
    await sessionStarted(page);
    const fragment = locate(page);

    await press(fragment, 'Close with a scenario running');

    const closed = fragment.getByText('The embedded application is closed');
    await expect(closed).toBeFocused();
    await expect(fragment.locator('h1')).toHaveCount(0);
    const [scenario] = named(
      await backend.rumUntil((e) => named(e, 'fragment-scenario').length > 0),
      'fragment-scenario'
    );
    expect(scenario.details).toMatchObject({
      status: 'abandoned',
      reason: 'disposed',
      metadata: { abandonedBy: 'disposed' }
    });
    await expect
      .poll(async () => (await backend.logs()).map((r) => r.message))
      .toContain('The fragment is closing');
  });

  test(`a scenario of the shell's goes on in the fragment ${name}, which names it as its parent`, async ({
    page,
    backend
  }) => {
    await openLab(page, path);
    await sessionStarted(page);
    const fragment = locate(page);
    await expect(fragment.locator('h1')).toBeVisible();

    await press(page, 'Run one across both apps');

    const events = await backend.rumUntil(
      (e) =>
        named(e, 'lab-parent').length > 0 &&
        named(e, 'fragment-scenario').length > 0
    );
    const [parent] = named(events, 'lab-parent');
    const children = named(events, 'fragment-scenario');
    expect(children).toHaveLength(1);
    expect(children[0].details).toMatchObject({
      status: 'success',
      application,
      parentScenarioId: parent.details.scenarioId
    });
    expect(parent.details).toMatchObject({
      status: 'success',
      application: 'watchtower-lab'
    });
    await expect(fragment.locator('.lab-readout')).toContainText(
      parent.details.scenarioId
    );
  });
}

/** What a person sees of the embedded application's box: its size, edge and background. */
async function embeddedLook(page: Page, path: string) {
  await openLab(page, path);
  const viaIframe = path === 'iframe';
  const host = page.locator(viaIframe ? 'iframe.lab-fragment' : 'web-fragment');
  await expect(host).toBeVisible();
  await expect(
    (viaIframe ? page.frameLocator('iframe.lab-fragment') : host).locator('h1')
  ).toHaveText('Embedded application');

  const box = (await host.boundingBox())!;
  const edge = await host.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      border: `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
      radius: style.borderRadius,
      background: style.backgroundColor
    };
  });
  // In an iframe the app paints its own page over the frame's background.
  const own = viaIframe
    ? await page
        .frameLocator('iframe.lab-fragment')
        .locator('body')
        .evaluate((body) => getComputedStyle(body).backgroundColor)
    : 'rgba(0, 0, 0, 0)';
  return {
    width: Math.round(box.width),
    height: Math.round(box.height),
    border: edge.border,
    radius: edge.radius,
    background: own === 'rgba(0, 0, 0, 0)' ? edge.background : own
  };
}

test('the embedded application looks the same in a plain iframe and as a Web Fragment', async ({
  page
}) => {
  const iframe = await embeddedLook(page, 'iframe');
  const webFragment = await embeddedLook(page, 'web-fragment');

  expect(webFragment).toEqual(iframe);
});

test('the fragment on its own, with no shell, carries on and sends nothing', async ({
  page
}) => {
  // Its own requests, not the backend's: a page that closed before this
  // test may still be sending.
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') {
      sent.push(r.url());
    }
  });
  await page.goto('/fragment-frame/');
  await expect(page.locator('h1')).toHaveText('Embedded application');
  await press(page, 'Track a BI event');
  await press(page, 'Log a warning');

  await page.waitForTimeout(2000);
  await expect(page.locator('p').first()).toContainText('Session — · user —');
  expect(sent).toEqual([]);
});

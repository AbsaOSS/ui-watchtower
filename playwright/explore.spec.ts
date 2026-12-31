import { readFileSync } from 'node:fs';
import { expect, named, openLab, press, test } from './lab';
import type { Page } from './lab';

/** Explore's "What was sent" cards, newest first. */
const cards = (page: Page) => page.locator('.lab-sent__card');

test('a first visit starts in Explore; once the Workbench is used, it starts there', async ({
  page
}) => {
  await page.goto('/?destination=noop');
  await expect(page).toHaveURL(/\/explore\?destination=noop$/);
  await expect(page.getByRole('main').locator('h1')).toHaveText('Home');
  await expect(page.locator('.lab-nav li a[aria-current="page"]')).toHaveText([
    'Home'
  ]);

  await openLab(page, 'bi');
  await page.goto('/?destination=noop');
  await expect(page).toHaveURL(/\/scenarios\?destination=noop$/);
});

test('the area switch leads to the same subject in the other area, without a reload, keeping what was sent', async ({
  page
}) => {
  await openLab(page, 'explore/feature-health?destination=noop');
  await press(page, 'Customer gives up');
  await expect(cards(page).first()).toContainText('checkout');
  await page.evaluate(() => ((window as { labMark?: number }).labMark = 1));

  const area = page.getByRole('group', { name: 'Lab area' });
  await area.getByRole('link', { name: 'Workbench' }).click();
  await expect(page).toHaveURL(/\/scenarios\?destination=noop$/);
  await expect(page.locator('.lab-chips, .lab-run-settings')).not.toHaveCount(
    0
  );
  await area.getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/explore\/feature-health\?destination=noop$/);
  await expect(cards(page).first()).toContainText('abandoned');
  expect(
    await page.evaluate(() => (window as { labMark?: number }).labMark)
  ).toBe(1);
  await expect(area.getByRole('link', { name: 'Explore' })).toHaveAttribute(
    'aria-current',
    'true'
  );
});

test("Home's logo blinks, builds its tower level by level, then sends waves from its top, and ends as the logo", async ({
  page
}) => {
  await openLab(page, 'explore');
  const logo = page.locator('.lab-emblem');
  const { length, levels, waves } = await logo.evaluate(async (svg) => {
    const animations = svg.getAnimations({ subtree: true });
    await Promise.all(animations.map((animation) => animation.finished));
    const parts = (selector: string) =>
      [...svg.querySelectorAll(selector)].map((part) => ({
        delay: parseFloat(getComputedStyle(part).animationDelay),
        opacity: getComputedStyle(part).opacity
      }));
    return {
      length: Math.max(
        ...animations.map((animation) =>
          Number(animation.effect?.getComputedTiming().endTime)
        )
      ),
      levels: parts('.lab-emblem__level'),
      waves: parts('.lab-emblem__wave')
    };
  });
  expect(levels.map((level) => level.opacity)).toEqual(['1', '1', '1', '1']);
  expect(waves.map((wave) => wave.opacity)).toEqual(['0', '0', '0']);
  const delays = [...levels, ...waves].map((part) => part.delay);
  expect(delays[0]).toBeGreaterThan(0);
  expect(delays).toEqual([...new Set(delays)].sort((a, b) => a - b));
  // Longer, and it would need a way to pause it (WCAG 2.2.2).
  expect(length).toBeLessThan(5000);
  await expect(logo.locator('.lab-emblem__lower-lid')).toBeHidden();
});

test("Home's logo opens as an eye, whose lids meet, and the lower one becomes the tower's top level", async ({
  page
}) => {
  await openLab(page, 'explore');
  /** Both ends of a line on the screen, that long after the page opened. */
  const ends = (selector: string, time: number) =>
    page.locator('.lab-emblem').evaluate(
      (svg, [part, at]) => {
        for (const animation of svg.getAnimations({ subtree: true })) {
          animation.pause();
          animation.currentTime = Number(at);
        }
        const path = svg.querySelector<SVGPathElement>(String(part))!;
        return [0, path.getTotalLength()].flatMap((length) => {
          const point = path.getPointAtLength(length);
          const { x, y } = new DOMPoint(point.x, point.y).matrixTransform(
            path.getScreenCTM()!
          );
          return [Math.round(x), Math.round(y)];
        });
      },
      [selector, time]
    );
  expect(await ends('.lab-emblem__lower-lid', 0)).toEqual(
    await ends('.lab-emblem__upper-lid', 0)
  );

  const landed =
    1000 *
    (await page
      .locator('.lab-emblem__level')
      .first()
      .evaluate((level) => parseFloat(getComputedStyle(level).animationDelay)));
  expect(await ends('.lab-emblem__lower-lid', landed)).toEqual(
    await ends('.lab-emblem__level', landed + 10)
  );
});

test("the levels of Home's tower never overlap as they appear", async ({
  page
}) => {
  await openLab(page, 'explore');
  const gaps = await page.locator('.lab-emblem').evaluate((svg) => {
    const animations = svg.getAnimations({ subtree: true });
    const levels = [
      ...svg.querySelectorAll<SVGPathElement>('.lab-emblem__level')
    ];
    /** The top and the bottom of a level on the screen. */
    const edges = (level: SVGPathElement) => {
      const { x, y } = level.getPointAtLength(0);
      const matrix = level.getScreenCTM()!;
      const middle = new DOMPoint(x, y).matrixTransform(matrix).y;
      const half =
        (parseFloat(getComputedStyle(level).strokeWidth) * matrix.d) / 2;
      return { top: middle - half, bottom: middle + half };
    };
    // Between each level, from its start on, and the one above it.
    return levels.slice(1).flatMap((level, i) => {
      const start = 1000 * parseFloat(getComputedStyle(level).animationDelay);
      return [0, 100, 200, 300, 400].map((time) => {
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = start + time;
        }
        return edges(level).top - edges(levels[i]).bottom;
      });
    });
  });
  expect(gaps).toHaveLength(15);
  expect(Math.min(...gaps)).toBeGreaterThan(2);
});

test("the waves of Home's logo start above its arc, with a gap", async ({
  page
}) => {
  await openLab(page, 'explore');
  const gap = await page.locator('.lab-emblem').evaluate((svg) => {
    const wave = svg.querySelector<SVGPathElement>('.lab-emblem__wave')!;
    const arc = svg.querySelector<SVGPathElement>('.lab-emblem__upper-lid')!;
    const start = 1000 * parseFloat(getComputedStyle(wave).animationDelay);
    for (const animation of svg.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = start;
    }
    /** The middle of a line on the screen, and how wide a unit of it is. */
    const middle = (path: SVGPathElement) => {
      const { x, y } = path.getPointAtLength(path.getTotalLength() / 2);
      const matrix = path.getScreenCTM()!;
      return {
        y: new DOMPoint(x, y).matrixTransform(matrix).y,
        unit: matrix.d
      };
    };
    const width = (path: SVGPathElement) =>
      parseFloat(getComputedStyle(path).strokeWidth);
    // The arc's line is as wide on the screen however it is scaled.
    const arcTop = middle(arc).y - width(arc) / 2;
    const { y, unit } = middle(wave);
    return arcTop - (y + (width(wave) * unit) / 2);
  });
  expect(gap).toBeGreaterThan(3);
});

test("Home shows where each kind goes, none of them needed: events to RUM or another destination, logs to the app's own backend", async ({
  page
}) => {
  await openLab(page, 'explore');
  const flow = page.getByRole('list', { name: 'Where telemetry goes' });
  const steps = flow.locator('.lab-flow__step');
  await expect(steps.locator('.lab-flow__title')).toHaveText([
    'Your app uses any of',
    'ui-watchtower',
    'Destinations',
    'Your dashboards'
  ]);
  await expect(steps.last()).toContainText('Each kind works alone.');
  await expect(steps.first().getByRole('listitem')).toHaveText([
    /^Scenarios/,
    /^BI events/,
    /^Logs/
  ]);
  await expect(steps.nth(2).getByRole('listitem')).toHaveText([
    /Scenarios.*BI events.*AWS CloudWatch RUM/,
    /another destination.*You write it once/,
    /Logs.*Your own log backend/
  ]);
});

test("the lines on Home's diagram stay apart, so each can be followed", async ({
  page
}) => {
  await openLab(page, 'explore');
  const apart = await page.locator('.lab-flow__lines').evaluateAll((drawings) =>
    drawings.map((drawing) => {
      const [scenarios, events] = ['scenario', 'bi'].map((kind) => {
        const line = drawing.querySelector<SVGPathElement>(
          `.lab-flow--${kind}`
        )!;
        const matrix = line.getScreenCTM()!;
        return Array.from({ length: 41 }, (_, i) => {
          const { x, y } = line.getPointAtLength(
            (line.getTotalLength() * i) / 40
          );
          return new DOMPoint(x, y).matrixTransform(matrix);
        });
      });
      return Math.min(
        ...scenarios.flatMap((one) =>
          events.map((other) => Math.hypot(one.x - other.x, one.y - other.y))
        )
      );
    })
  );
  expect(apart).toHaveLength(3);
  expect(Math.min(...apart)).toBeGreaterThan(12);
});

test("with less motion asked for, Home's logo is there at once, still", async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page, 'explore');
  const logo = page.locator('.lab-emblem');
  await expect(logo).toBeVisible();
  expect(
    await logo.evaluate((svg) => svg.getAnimations({ subtree: true }).length)
  ).toBe(0);
  await expect(logo.locator('.lab-emblem__level').last()).toHaveCSS(
    'opacity',
    '1'
  );

  // Drawn in the page, so that it can move: the same picture as the file's,
  // without the name under its mark. Both in the page, as WebKit draws the
  // shadow of an image file coarsely.
  const file = readFileSync('assets/logo/logo-stacked-light.svg', 'utf8');
  const mark = file.replace(
    'viewBox="0 0 560 244" width="560" height="244"',
    'viewBox="200 0 158.72 158.72" style="flex: none; width: 8rem"'
  );
  const shots = [await logo.screenshot()];
  await logo.evaluate((svg, source) => (svg.outerHTML = source), mark);
  shots.push(await page.locator('.lab-hero > svg').screenshot());
  const different = await page.evaluate(
    async (pictures) => {
      const [one, other] = await Promise.all(
        pictures.map(async (picture) => {
          const image = new Image();
          image.src = `data:image/png;base64,${picture}`;
          await image.decode();
          const { width, height } = image;
          const canvas = new OffscreenCanvas(width, height).getContext('2d')!;
          canvas.drawImage(image, 0, 0);
          return canvas.getImageData(0, 0, width, height).data;
        })
      );
      return one.filter((value, i) => Math.abs(value - other[i]) > 24).length;
    },
    shots.map((shot) => shot.toString('base64'))
  );
  expect(different).toBe(0);
});

test('scenarios, BI events and logs have a section of their own, in both areas', async ({
  page
}) => {
  await openLab(page, 'explore');
  const section = (name: string) =>
    page
      .getByRole('navigation', { name: 'Lab pages' })
      .getByRole('list', { name, exact: true })
      .getByRole('link');
  const features = ['Health', 'Usage', 'Logs'];
  const others = ['Personal data', 'When RUM fails', 'Apps inside apps'];
  await expect(section('Your features')).toHaveText(features);
  await expect(section('Your app')).toHaveText(others);

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText([
    'Your features',
    'Your app'
  ]);
  const topics = main.locator('.lab-topics');
  await expect(topics.nth(0).locator('strong')).toHaveText(features);
  await expect(topics.nth(1).locator('strong')).toHaveText(others);

  await page
    .getByRole('group', { name: 'Lab area' })
    .getByRole('link', { name: 'Workbench' })
    .click();
  await expect(section('Telemetry')).toHaveText([
    'Scenarios',
    'BI events',
    'Logging'
  ]);
  await expect(section('Common')).toHaveText([
    'Identity',
    'Privacy',
    'Lifecycle'
  ]);
  await expect(section('Embedded apps')).toHaveText(['Iframe', 'Web Fragment']);
});

test('the nav marks only the open page, not Home above it', async ({
  page
}) => {
  await openLab(page, 'explore/feature-health');
  await expect(page.locator('.lab-nav li a[aria-current="page"]')).toHaveText([
    'Health'
  ]);
});

test('away from its section, a feature page has its full name', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await openLab(page, 'explore/feature-usage');
  await expect(page).toHaveTitle('Feature usage · UI Watchtower Lab');
  await expect(page.locator('h1')).toHaveText('Feature usage');
  await expect(page.locator('.lab-nav__toggle')).toContainText('Feature usage');
});

test('Feature health: each ending shows as a card, followed until RUM has it', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/feature-health');
  await press(page, 'Customer pays');
  const paid = cards(page).first();
  await expect(paid).toContainText('✓ success', { timeout: 5000 });
  await expect(paid).toContainText('steps: review-cart');
  await expect(paid).toContainText('✓ Received by RUM', { timeout: 15_000 });

  await press(page, 'Payment fails');
  await expect(cards(page).first()).toContainText('✗ failure');
  await expect(cards(page).first()).toContainText(
    'The payment service is unavailable'
  );

  await press(page, 'Search three times');
  await expect(cards(page).filter({ hasText: 'search' })).toHaveCount(3, {
    timeout: 5000
  });
  const statuses = (
    await backend.rumUntil((e) => named(e, 'search').length === 3)
  )
    .filter((e) => e.details.scenarioName === 'search')
    .map((e) => e.details.status)
    .sort();
  expect(statuses).toEqual(['abandoned', 'abandoned', 'success']);
});

test('Feature usage: a double-click is counted once, or twice with the setting off', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/feature-usage');
  await press(page, 'Double-click it');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('✓ Received by RUM', {
    timeout: 15_000
  });

  await page
    .locator('cps-switch', { hasText: 'Count a repeat within 400 ms once' })
    .locator('label.cps-switch')
    .click();
  await press(page, 'Apply and reload');
  await expect(page).toHaveURL(/[?&]bi\.dedupWindowMs=0$/);
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(page.locator('.lab-run-banner')).toContainText(
    '1 library setting changed'
  );
  await backend.reset();
  await press(page, 'Double-click it');
  await expect(cards(page)).toHaveCount(2);
  await backend.rumUntil((e) => named(e, 'theme_changed').length === 2);
});

test('Personal data: the email and card number never reach RUM', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/personal-data');
  await press(page, 'Save the profile');
  const saved = cards(page).filter({ hasText: 'profile_saved' });
  await expect(saved).toHaveCount(1);
  await expect(saved).not.toContainText('anna.smith@example.com');
  await expect(saved).not.toContainText('4111 1111 1111 1111');
  await expect(saved).not.toContainText('hunter2');

  const [event] = named(
    await backend.rumUntil((e) => named(e, 'profile_saved').length > 0),
    'profile_saved'
  );
  const wire = JSON.stringify(event.details);
  expect(wire).not.toContain('anna.smith@example.com');
  expect(wire).not.toContain('4111 1111 1111 1111');
  expect(wire).not.toContain('hunter2');
  await expect(page.locator('.lab-scrubbed')).not.toContainText(
    'anna.smith@example.com'
  );
});

test('Feature logs: a line for information is logged, and stays out of RUM', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/feature-logs');
  await press(page, 'Something happened');
  const card = cards(page).filter({ hasText: 'The order was placed' });
  const level = card.locator('.lab-sent__outcome');
  await expect(level).toHaveText('log');
  // Blue, beside the orange of a warning and the red of an error.
  await expect(level).toHaveCSS('color', 'rgb(0, 107, 186)');
  await expect(card).toContainText('Received by the log backend');
  await expect(cards(page)).toHaveCount(1);
  expect(await backend.logs()).toContainEqual(
    expect.objectContaining({ message: 'The order was placed', level: 'log' })
  );
});

test('Feature logs: an error is logged, and its copy sent to RUM', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/feature-logs');
  await press(page, 'Something broke');
  await expect(
    cards(page).filter({ hasText: 'Saving the order failed' })
  ).toHaveCount(1);
  await expect(
    cards(page).filter({ hasText: "RUM's copy of an error log" })
  ).toHaveCount(1);
  await expect
    .poll(async () => (await backend.logs()).map((r) => r.message))
    .toContain('Saving the order failed');
});

test('When RUM fails: the app carries on, and the banner leads back to the defaults', async ({
  page,
  backend
}) => {
  await openLab(page, 'explore/when-rum-fails');
  await press(page, 'RUM is switched off');
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(page.getByRole('main')).toContainText(
    'This load: RUM is switched off',
    { timeout: 15_000 }
  );
  await expect(page.locator('.lab-run-banner')).toContainText(
    'RUM broker: null'
  );

  await press(page, 'Check out');
  await expect(cards(page).first()).toContainText(
    'Handed to RUM, which is off for this page'
  );

  await press(page, 'Reset to defaults');
  await expect(page.locator('html[data-lab-ready]')).toHaveCount(1);
  await expect(page.locator('.lab-run-banner')).toHaveCount(0);
  expect((await backend.state()).brokerMode).toBe('ok');
});

test('a run off the defaults says so in Explore', async ({ page }) => {
  await openLab(page, 'explore/feature-usage?destination=noop');
  await expect(page.locator('.lab-run-banner')).toContainText(
    'destination: noop'
  );
  await press(page, 'Change the theme');
  await expect(cards(page).first()).toContainText(
    'Handed to the noop destination, which sends nothing'
  );
});

test("Explore's banner names the features that are off, and counts the other settings", async ({
  page
}) => {
  await openLab(page, 'explore/feature-health', {
    scenarios: { enabled: false, maxSteps: 5 },
    bi: { enabled: false }
  });
  await expect(page.locator('.lab-run-banner')).toContainText(
    'scenarios off, BI events off, 1 library setting changed.'
  );
});

test('Apps inside apps: in an iframe or as a Web Fragment, the embedded app’s events are marked as its own, and which it is', async ({
  page
}) => {
  await openLab(page, 'explore/apps-inside-apps');
  const main = page.getByRole('main');
  await expect(main.locator('.lab-topic__deeper').getByRole('link')).toHaveText(
    ['Iframe', 'Web Fragment']
  );

  const card = main.locator('.lab-card', { hasText: 'An embedded app' });
  await expect(card.getByRole('radio', { name: 'Iframe' })).toBeChecked();
  const frame = page.frameLocator('iframe.lab-fragment');
  await expect(frame.locator('h1')).toHaveText('Embedded application');
  await press(frame, 'Track a BI event');
  await expect(cards(page)).toContainText(['↪ from Iframe app'], {
    timeout: 10_000
  });

  // The one it was in goes; what it sent stays.
  await card.locator('label', { hasText: 'Web Fragment' }).click();
  await expect(page.locator('iframe.lab-fragment')).toHaveCount(0);
  const fragment = page.locator('web-fragment');
  await expect(fragment.locator('h1')).toHaveText('Embedded application');
  await press(fragment, 'Track a BI event');
  await expect(cards(page)).toContainText(
    ['↪ from Web Fragment app', '↪ from Iframe app'],
    { timeout: 10_000 }
  );
});

test('signed in from the header, on a phone too, what is sent says who', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLab(page, 'explore/feature-usage');
  const user = page.locator('.lab-header .lab-user');
  await user.click();
  await page.getByRole('menuitem', { name: 'Sign in as Anna' }).click();
  await expect(user).toHaveAccessibleName('Signed in as Anna');
  await press(page, 'Change the theme');
  await expect(cards(page).first()).toContainText('user: Anna');
});

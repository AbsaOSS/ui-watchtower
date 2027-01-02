<p align="center">
  <img src="assets/logo/logo-stacked-light.svg#gh-light-mode-only" alt="UI Watchtower" width="280">
  <img src="assets/logo/logo-stacked-dark.svg#gh-dark-mode-only" alt="UI Watchtower" width="280">
</p>

# UI Watchtower

Telemetry for frontend applications, in three parts:

- **Scenarios** — did a user's task or a workflow succeed, and how long did
  it take?
- **BI events** — which features are used?
- **Logs** — what exactly happened?

Events go to AWS CloudWatch RUM or another destination you choose; logs go
to a backend you provide.

It comes as two packages, each with its own version:

| Package                                                                                          | Use it in                                                                                                                                              | Guide                                          |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| [`@absaoss-cps/ui-watchtower`](https://www.npmjs.com/package/@absaoss-cps/ui-watchtower)         | Any frontend: plain JavaScript or TypeScript, or any framework. Framework adapters are built on it ([how](docs/ADAPTERS.md)).                          | [README](projects/ui-watchtower/README.md)     |
| [`@absaoss-cps/ngx-ui-watchtower`](https://www.npmjs.com/package/@absaoss-cps/ngx-ui-watchtower) | Angular applications. A thin adapter over `@absaoss-cps/ui-watchtower`: Angular providers, injectable services and Observables around the same engine. | [README](projects/ngx-ui-watchtower/README.md) |

Each guide is also the package's npm page. How it is designed:
[projects/ngx-ui-watchtower/DESIGN.md](projects/ngx-ui-watchtower/DESIGN.md).

## Layout

```text
projects/ui-watchtower/
  src/          @absaoss-cps/ui-watchtower — the framework-independent engine
  rxjs/         secondary entry point — @absaoss-cps/ui-watchtower/rxjs
  rum/          secondary entry point — @absaoss-cps/ui-watchtower/rum
  type-tests/   consumer type tests, without a framework
  README.md     usage guide, published to npm
  package.json  the published package's manifest
projects/ngx-ui-watchtower/
  src/              main entry point — @absaoss-cps/ngx-ui-watchtower
  rum/              secondary entry point — @absaoss-cps/ngx-ui-watchtower/rum
  event-inspector/  secondary entry point — @absaoss-cps/ngx-ui-watchtower/event-inspector
  type-tests/       consumer type tests
  README.md         usage guide, published to npm
  DESIGN.md         full design
  package.json      the published package's manifest
projects/watchtower-lab/           the UI Watchtower Lab: a testing app, never published
  server/                          its server: mock backend, fragment gateway, SSR
projects/watchtower-lab-fragment/  the lab's embedded application: a second app it embeds
playwright/                        the lab's end-to-end suite (Playwright)
docs/                              ADAPTERS.md: how to write a framework adapter
scripts/                           the public API snapshot and the packaging smoke test
```

The Angular package depends on the core, never the other way round. Each
package has its own version; a core release also releases the Angular
package, with its dependency moved (see [Releases](#releases)).

## Getting started

Requires Node.js 22 or later.

```bash
npm install
npm run test
npm run build
```

The packages are built to `dist/ui-watchtower` and `dist/ngx-ui-watchtower`,
the core first: the Angular package compiles against the built core, as an
application does. Tests and the typecheck read the core's source.

## Scripts

| Script                  | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `npm run build`         | Builds both packages (production), the core first              |
| `npm run watch`         | Builds the core, then rebuilds the Angular package on change   |
| `npm run test`          | Runs the unit tests of both packages (Jest)                    |
| `npm run test:core`     | Runs the core's unit tests only: plain Jest, no Angular        |
| `npm run test:coverage` | Runs the unit tests with coverage, as CI does; fails below 90% |
| `npm run typecheck`     | Builds the core, then type-checks every tsconfig and type test |
| `npm run api:check`     | Builds both packages, then compares their public APIs          |
| `npm run api:update`    | Builds both packages, then rewrites their snapshots            |
| `npm run smoke`         | Installs the built packages, packed, into throwaway consumers  |
| `npm run lab`           | Starts the UI Watchtower Lab on http://localhost:4280          |
| `npm run lab:build`     | Builds the lab's fragment and shell                            |
| `npm run e2e`           | Builds the lab and runs the Playwright suite                   |
| `npm run e2e:ui`        | Builds the lab, and opens the suite in Playwright's UI         |
| `npm run lint`          | ESLint, no warnings allowed                                    |
| `npm run format`        | Formats with Prettier                                          |
| `npm run format:check`  | Checks formatting without writing                              |

Four checks guard what consumers depend on:

- **Type tests** (`type-tests/` in each package) compile a consumer that uses
  every public export, and one that augments the name registries: registered
  names accepted, others rejected, `string` while nothing is registered. The
  Angular package's are compiled by the Angular compiler, the core's by plain
  `tsc`.
- **The API snapshots** (`public-api.snapshot.json` in each package) record
  every export of the built packages with its members and signatures. After an intended change, run `npm run api:update` and review
  the diff.
- **The broadcast wire fixture**
  (`projects/ngx-ui-watchtower/src/lib/sinks/uwt-broadcast/uwt-broadcast.wire.fixture.json`) records
  every message a shell and a fragment exchange. Shells and fragments are
  deployed separately, so it changes only with a deliberate protocol change:
  `UPDATE_WIRE_FIXTURE=1 npm test` records it again. Every pairing of an
  Angular or framework-free shell and fragment is held to it.
- **The smoke test** (`scripts/smoke/`) packs both packages and installs the
  tarballs, outside this workspace, into a framework-free Node consumer (no
  Angular, RxJS or `aws-rum-web` installed), a TypeScript one (the core's
  type tests, and a project without the DOM typings), and an unchanged
  Angular application, prerendered as a fragment without `aws-rum-web`, as a
  shell with `/rum`, and with the Event Inspector. It installs from the
  registry, so it needs a network.

## UI Watchtower Lab

A testing app for the library, built from its source, so a change shows up
on save. `npm run lab` starts it on http://localhost:4280. Its shell is
rendered on the server, then hydrated. Its server (`server/server.ts`, which
`ng serve` runs too) also has a mock backend, which stands in for everything
the library talks to: the real `aws-rum-web` runs against a mock RUM broker
and dataplane, fully offline, and logs go to a mock log backend.

It has two areas over the same run, switched at the top of the nav: each
leads to the other's page on the same subject, without a reload, so the
session, the settings and what was sent carry over. `/` opens the area used
last, and **Explore** on a first visit.

**Explore** is for people who want to see what telemetry records: app
developers, product owners, analysts, testers and new contributors. Its
**Home** page shows how an event travels, then one page per question, in two
groups. **Your features**, the library's three kinds of telemetry: **Health**
(scenarios), **Usage** (BI events) and **Logs**. **Your app**, what is set up
once for all of it: **Personal data** (redaction), **When RUM fails** (the mock
broker's answers) and **Apps inside apps** (the embedded app, in an iframe or as
a Web Fragment).
Each has a few examples in plain words, **What was sent**, as readable cards
followed until the mock backend has them, with their raw JSON a click away, and
the code an app writes for the same. Some also **Try a setting**: one switch,
which applies at once, as in Settings.

The **Workbench** has every control, one page per concern, in four groups.
**Telemetry**, the same three kinds: **Scenarios**, **BI events** and
**Logging**. **Common**, what they share: **Identity**, **Privacy** and
**Lifecycle**. The pages of both have a **Results** column beside their
buttons — the page's own readout, and what it sent, ticked once the mock
backend has it, or why nothing reaches RUM in this run. **Embedded apps**:
**Iframe** and **Web Fragment** (the same second app in a plain iframe, and as a
[Web Fragment](https://web-fragments.dev) through the server's gateway,
each forwarding through the shell over the tab's own channel, with the
shell's event namespace, and with the features the shell turns off turned off
too). There, **Close with a scenario running** ends the second app while the
page stays, and **Run one across both apps** starts a scenario in the shell
that the second app goes on with, through `parentScenarioId`. **Tools**:
**Event Inspector** (every dock, showing the one it is in, event generators,
and the `--uwt-inspector-inset-*` opt-in on the lab's fixed header and status
bar) and **On the wire**: what the mock backend actually received.

**Scenarios** starts with one run step by step: **Start scenario**, with a
time limit or **No limit** (and, under **More options**, everything else
`start()` takes), then add to it while it runs: steps that insert or read a
record in the mock backend, or stay open until ended by hand, repeated work,
and data. A timeline shows each step as it opens and closes, and its line
fills towards the time limit beside a countdown; Results shows `toRecord()`
as it changes. **Complete**, **Fail**, **Incomplete** or **Cancel** ends it,
or the library does when its time is up. It keeps running on the lab's other
pages, and as settings change, with a dot beside Scenarios in the nav; a
reload ends it as abandoned, and its card still shows it. **Send an
event as each step closes** (`emitLifecycleEvents`) lets the Event Inspector
follow it live, and its **Same scenario** shows that one's events alone. There
is no pause, as the library has none.

**Settings**, opened from the header's gear, sets up the run every page
shares. It is part of neither area: it opens as a sheet over the page, whose
menu stays in sight beside it, dimmed, with an address of its own, so links to
it, a reload and Back work. It has a page per section, listed beside it by
area, and opens at the one about the page it was opened from: BI events from
**BI events** or **Usage**, RUM broker from **When RUM fails**, and the
Overview from **Home**. **Back to** the page it was opened from closes it, as
do the gear, Escape and the dimmed part.
**Library**: App identity, Delivery, Scenarios, BI events, Logging, Privacy &
redaction and Event Inspector. **Mock backend**: RUM broker and App monitor.
**Diagnostics**: Debug flags. **Advanced**: Configuration as JSON, and the
Effective configuration. A setting says what it does, from the library's
documentation (and aws-rum-web's, for the app monitor), and, once it is
**Modified**, the lab's default, with a Reset; the list counts each section's
modified settings. The **Overview** lists them all by where they are kept, so
it's plain what a link carries, to reset each or all, which **Undo** takes
back.
**Find a setting** finds one by its name, its name in the JSON or what it
does, and shows it in its section; pressing `/` outside a field jumps to it.
On a narrow screen the sheet takes the full width, and the sections fold into
a picker.

A change applies at once, in Settings as in Explore, and the page stays as it
is; what is typed applies after a short pause. The library reads its settings
once, as it starts, so the lab starts the part that takes the setting again:
RUM for its destination or the broker's answer, the services for scenarios, BI
events and logging. What is under way goes on as it started: a running
scenario, and an open Event Inspector, which takes its own settings the next
time it opens.

What the lab keeps, and where:

- **In the address**, for links and reloads: every setting other than the
  lab's default, the mock broker's too. It is read as a page loads, and
  written at each change.
- **In this tab's sessionStorage**, for other pages and reloads: the work in
  hand. What was sent, the results, the last scenario run by hand, text being
  typed, who is signed in, and the page Settings was opened from. A new tab
  starts afresh.
- **In this browser's localStorage**, where the library reads them: the debug
  flags, and the Event Inspector's own preferences.
- **In a cookie**, for the server: the area used last, which `/` opens.

Back and Forward move between pages, and never undo a setting.

Pages lead to their settings too. Where one names a setting's value, it is
this run's, with a link beside it to that setting: **Change** beside the
Event Inspector's shortcut, the default timeout of scenarios, the window for
repeated BI events or a logger's level. A page's own switch for a setting has
**See it in Settings**. Where a setting keeps something from working, the page
says so, with a link such as **Turn on scenarios**; with the Event Inspector
off, its button in the header is that link. Closing Settings goes back to the
link that opened it.

The header is the same in both areas. Its logo and name lead to Explore's
**Home** page. While some settings differ from the lab's defaults, **Changed
settings** beside them counts these, and names them on hover or focus: those in
the address and the debug flags, the same ones Settings' **Overview** lists,
where it leads, to reset each or all. On a narrow screen, or beside a docked
pane, the page list folds behind **Pages**.
The header's **Event Inspector** button opens the inspector, and closes it again.
The header also says who is signed in, or **Signed out**: its menu signs in as
Anna or Ben, or out, on any page, and leads to **Identity**. The fragments sign
in and out too. On a phone it is an icon, as is the **Event Inspector** button.

The settings as the address has them:

| Query                   | Effect                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `?destination=noop`     | The noop destination instead of RUM                                                           |
| `?destination=custom`   | The lab's own sink, through `provideUwtTelemetryDestination`                                  |
| `?telemetry=off`        | Telemetry off, through `withTelemetryEnabled`'s factory form                                  |
| `?channel=shared`       | The shell on the default broadcast channel, shared by every tab: their hosts elect one leader |
| `?inspector=off`        | The Event Inspector disabled                                                                  |
| `?inspector=noshortcut` | The Event Inspector without its shortcut                                                      |
| `?<section>.<setting>=` | A library setting laid over the lab's own, e.g. `?logging.minLevel=warn`                      |

The sections are `identity` (`eventNamespace`), `scenarios`, `logging`, `bi`,
`redaction` and `inspector`, each with the settings its `with…` function or
`provideUwtEventInspector` takes: a pattern is a `RegExp` source, and the one
value transform is `mask-order-ids`. One more, `lab`, is the lab's own:
`?lab.logBatching=true` makes its log provider batch, and send when the
library flushes it. `?scenarios.enabled=false`, and the same for `bi` and
`logging`, turns one feature off while RUM keeps running: Results and
**What was sent** then name it. A value reads as JSON, or else as text:
`?scenarios.emitLifecycleEvents=true`, `?bi.dedupWindowMs=0`,
`?redaction.scanValuePatterns=["email"]`. **Settings** edits them,
with a control for each setting — switches, numbers, lists to pick from, lists
of patterns, and editors for logger levels and the inspector's shortcuts — and
the JSON itself, and refuses a section, setting or type the library doesn't
have.

The mock RUM broker's answer is set in **Settings** too, under **RUM
broker**, or with `?rum.mode=fail`. Each page sends its own along, so tabs
don't change each other's:

| Mode                        | The broker                                                   |
| --------------------------- | ------------------------------------------------------------ |
| `ok`                        | Answers normally                                             |
| `null`                      | Turns RUM off for the page                                   |
| `fail`                      | Errors; the app carries on                                   |
| `short-expiry`              | Gives credentials that are refreshed within seconds          |
| `flaky`                     | Fails twice, then answers: the sink retries, then catches up |
| `invalid`                   | Sends a pattern as a string: the sink doesn't start RUM      |
| `null-on-refresh`           | Turns RUM off at the first refresh                           |
| `no-credentials-on-refresh` | Refreshes without credentials: the sink keeps the old ones   |

It also sets RUM's own `telemetries` (the library's default, or any of
`errors`, `performance`, `interaction`, `http` and `replay`, down to none:
`?rum.telemetries=["http"]`), and, under **App monitor**, the broker's app
monitor config (`?broker.sessionSampleRate=0`): controls for the
settings most worth trying (`sessionSampleRate`, `sessionEventLimit`,
`dispatchInterval`, `allowCookies`, `enableXRay`, `disableAutoPageView`,
`recordResourceUrl` and the pages to include or exclude), and a JSON object
laid over it for the rest, such as `{ "sessionSampleRate": 0 }`.

### Automated tests

`npm run e2e` builds the lab and runs the suite in `playwright/` on Chromium
and WebKit, checking what the mock backend received against what each page
sends. It covers every control on every lab page: the whole scenario API, a
scenario run step by step and `traceScenario`, BI events, logging and log queries, identity, redaction,
flushing, each feature turned off on its own, server rendering and
hydration, both fragment pages, an embedded app closed while its scenario runs
or going on with the shell's, two tabs on
their own channels or one shared, a custom destination, every broker mode
and RUM's start-up and refresh, RUM's telemetries, the library's settings
through the URL and as they change on the page, what the lab keeps through
navigation and reloads, the links from the pages to them, the debug flags, and the
Event Inspector's docks,
shortcut, pause, kinds, search, filters, export, paging, resizing, links
between an error and its log event, and events kept from before opening —
Explore's topics, each followed to the mock backend, and the area switch — and
the lab's own frame: results beside the buttons, the header and its count of
changed settings, the nav folding when narrow, and no page wider than a phone. It
also runs axe-core's
WCAG 2.2 A and AA rules on every lab page and on the Event Inspector with its
Export menu and filter help open, measures the contrast of its coloured
text, and checks its states under forced colours. Internal edge cases —
timers longer than 24 days, giving up after five minutes, no Web Locks or
storage, message validation, start-up errors — are left to the unit tests.

It runs the built server on http://localhost:4390, beside `npm run lab`,
starting its own each time: one already on that port stops it, rather than
serving an older build. The first time, download the browsers with
`npx playwright install chromium webkit`.

## Before you push

Run all of them — each catches something the others don't:

```bash
npm run test
npm run typecheck
npm run lint
npm run format:check
npm run build
npm run api:check
npm run e2e
npm run smoke
```

CI runs the same checks on every pull request and every push to `main`.

## Pull requests

PR titles must follow [Conventional Commits](https://www.conventionalcommits.org/),
for example `feat: add scenario timeout option` or `fix: flush logs on page hide`.
Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`, `revert`. A check enforces it; the `ignore-cc-check`
label skips it.

Squash-merge pull requests: the title then becomes the commit message on
`main`, and releases are built from those messages.

## Releases

Releases are automated with [release-please](https://github.com/googleapis/release-please)
— don't publish by hand. Each package has its own version and changelog, and
is released when it changes:

| A change to         | Releases                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------ |
| The Angular package | The Angular package                                                                        |
| The core            | The core, and a patch of the Angular package that moves its dependency to `^` the new core |
| Both                | Each, with its own bump                                                                    |

1. Every push to `main` updates one release PR, for every package with
   changes. `feat` bumps the minor version, `fix`, `perf` and `revert` the
   patch; until 1.0, a breaking change bumps the minor. Other types don't
   trigger a release.
2. The release PR holds each released package's version bump and
   `CHANGELOG.md` entry. When the core is released, Release Please's
   `node-workspace` plugin also moves the Angular package's dependency on the
   core and releases it as a patch, so it always depends on the core it was
   built against.
3. Merging it tags each release, `ui-watchtower-v<version>` or
   `ngx-ui-watchtower-v<version>` (until 0.4.0, the Angular package's tags
   were `v<version>`), and creates its GitHub release. GitHub Actions then
   publishes what was released, the core before the Angular package, through
   trusted publishing — no npm token.

**A failed publish** stops before the Angular package, so it never depends
on a core that isn't on npm. To finish a partial release, use **Re-run failed
jobs** on that workflow run: each package's step skips a version npm already
has.

**The core's first release is 0.1.0**, set by its `initial-version` in
`release-please-config.json`, and published by the workflow like every
release. npm adds a trusted publisher only to a package that exists, so
before the first release PR that releases the core is merged, an
`@absaoss-cps` owner publishes a placeholder, `0.0.0`, by hand:

```bash
npm login
mkdir ui-watchtower-placeholder && cd ui-watchtower-placeholder
echo '{ "name": "@absaoss-cps/ui-watchtower", "version": "0.0.0", "description": "Placeholder: the first release is 0.1.0", "license": "Apache-2.0" }' > package.json
npm publish --access public
```

Then, on npmjs.com, in the package's settings, add the trusted publisher the
Angular package has: GitHub Actions, `AbsaOSS/ui-watchtower`, workflow
`release-please.yml`. Once the workflow has published 0.1.0, deprecate the
placeholder:

```bash
npm deprecate @absaoss-cps/ui-watchtower@0.0.0 "Placeholder, use 0.1.0 or later"
```

If the release PR is merged first, publishing the core fails, and the
Angular package isn't published: add the trusted publisher, then re-run the
failed job.

`bootstrap-sha` in `release-please-config.json` is the commit tagged
`v0.4.0`: it keeps what that release shipped out of the first changelogs,
and is read only until both packages have a release. If another `v` release
reaches `main` first, set it to that release's commit. That commit is also
tagged `ngx-ui-watchtower-v0.4.0`, in the new format, so the Angular
package's first changelog compares from a tag that exists.

## License

Apache License 2.0.

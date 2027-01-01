import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
  PLATFORM_ID,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet
} from '@angular/router';
import {
  CpsIconComponent,
  CpsMenuComponent,
  CpsMenuItem,
  CpsTooltipDirective
} from 'cps-ui-kit';
import { filter } from 'rxjs';
import { UwtTelemetrySink } from '@absaoss-cps/ngx-ui-watchtower';
import { UwtEventInspectorService } from '@absaoss-cps/ngx-ui-watchtower/event-inspector';
import { LabActivity } from '../lab/lab-activity.service';
import { LabLayout } from '../lab/lab-layout.service';
import { LabRumCredentialsProvider } from '../lab/lab-rum-credentials.provider';
import { LabLiveScenario } from '../lab/lab-live-scenario.service';
import { LabReturnPage } from '../lab/lab-return-page';
import { LabRunBannerComponent } from '../lab/lab-run-banner.component';
import { ANNA, BEN, LAB_USER_NAMES } from '../lab/lab-users';
import { labTelemetriesLabel, LabWire } from '../lab/lab-wire.service';
import {
  EXPLORE_GROUPS,
  EXPLORE_PAGES,
  LAB_OPTIONS,
  SHELL_GROUPS,
  SHELL_PAGES,
  SHELL_SETTINGS
} from './shell.config';

/**
 * The broker's setting as this page load got it, and the next load's when
 * that differs: `ok → null after reload`.
 */
function inEffect(now?: string, next?: string): string {
  if (now === undefined) {
    return next ?? '…';
  }
  return next === undefined || next === now
    ? now
    : `${now} → ${next} after reload`;
}

/**
 * The area last used, for the server: it answers `/` with that area's start
 * page, Explore for a first visit.
 */
const AREA_COOKIE = 'watchtower-lab.area';

const PAGES = [...EXPLORE_PAGES, ...SHELL_PAGES];

/** The lab's frame: a fixed header, the pages, and a fixed status bar. */
@Component({
  selector: 'lab-root',
  imports: [
    CpsIconComponent,
    CpsMenuComponent,
    CpsTooltipDirective,
    LabRunBannerComponent,
    NgTemplateOutlet,
    RouterLink,
    RouterOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // On the document: Safari doesn't focus a button it clicks, so Escape
  // after opening the nav with the mouse wouldn't come from inside it.
  host: { '(document:keydown.escape)': 'closeNav()' },
  template: `
    <header class="lab-header">
      <a class="lab-home" routerLink="/explore" queryParamsHandling="preserve">
        <img
          class="lab-logo"
          src="assets/logo/logo-mark.svg"
          alt=""
          width="32"
          height="32" />
        <strong class="lab-title">UI Watchtower Lab</strong>
      </a>
      <!-- Inline when there's room; otherwise behind Run settings. Explore
        has none: a banner says when the run isn't the lab's default. -->
      @if (area() === 'workbench') {
        <div class="lab-chips">
          <ng-container [ngTemplateOutlet]="chips" />
        </div>
        <details #runSettings class="lab-run-settings">
          <summary>Run settings</summary>
          <div class="lab-run-settings__panel">
            <ng-container [ngTemplateOutlet]="chips" />
          </div>
        </details>
      }
      <span class="lab-spacer"></span>
      <button
        type="button"
        class="lab-user"
        aria-haspopup="menu"
        [attr.aria-expanded]="userMenuOpen()"
        [attr.aria-label]="userTitle()"
        (click)="toggleUserMenu($event)">
        <cps-icon icon="user" size="1.25rem" />
        <span class="lab-user__name">{{ userName() }}</span>
        <cps-icon icon="chevron-down-2" size="0.75rem" />
      </button>
      <!-- cps-menu needs a ResizeObserver, which a server doesn't have. -->
      @if (hydrated()) {
        <cps-menu
          [header]="userChoices().header"
          [items]="userChoices().items"
          [withArrow]="false"
          (menuShown)="userMenuOpen.set(true)"
          (menuHidden)="userMenuOpen.set(false)" />
      }
      <button
        type="button"
        class="lab-header-button"
        data-setting="start.inspector"
        [attr.aria-label]="
          inspectorOff
            ? 'Event Inspector: off. Turn it on, in Settings'
            : 'Event Inspector'
        "
        [attr.aria-pressed]="inspectorOff ? null : inspector.isOpen()"
        (click)="toggleInspector()">
        <cps-icon class="lab-header-button__icon" icon="eye" size="1.25rem" />
        <span class="lab-header-button__name"
          >Event Inspector{{ inspectorOff ? ': off' : '' }}</span
        >
      </button>
      <button
        #gear
        type="button"
        class="lab-header-icon"
        [class.lab-header-icon--active]="inSettings()"
        [attr.aria-label]="settings.label"
        [attr.aria-pressed]="inSettings()"
        [cpsTooltip]="inSettings() ? 'Close settings' : settings.label"
        tooltipOpenDelay="0"
        tooltipPosition="bottom"
        (click)="toggleSettings()">
        <cps-icon icon="settings" size="1.25rem" />
      </button>
    </header>

    <!-- Each chip leads to its setting; a custom config, to what differs. -->
    <ng-template #chips>
      <a
        class="lab-chip"
        routerLink="/settings/delivery"
        fragment="start.destination"
        data-setting="start.destination"
        queryParamsHandling="preserve"
        >destination: {{ options.destination }}</a
      >
      <a
        class="lab-chip"
        routerLink="/settings/delivery"
        fragment="start.telemetry"
        data-setting="start.telemetry"
        queryParamsHandling="preserve"
        >telemetry: {{ options.telemetry ? 'on' : 'off' }}</a
      >
      <a
        class="lab-chip"
        routerLink="/settings/rum-broker"
        fragment="rum.mode"
        data-setting="rum.mode"
        queryParamsHandling="preserve"
        >broker: {{ broker() }}</a
      >
      <a
        class="lab-chip"
        routerLink="/settings/rum-broker"
        fragment="rum.telemetries"
        data-setting="rum.telemetries"
        queryParamsHandling="preserve"
        >rum telemetries: {{ telemetries() }}</a
      >
      @if (options.channel === 'shared') {
        <a
          class="lab-chip"
          routerLink="/settings/delivery"
          fragment="start.channel"
          data-setting="start.channel"
          queryParamsHandling="preserve"
          >channel: shared</a
        >
      }
      @if (customConfig) {
        <a
          class="lab-chip"
          routerLink="/settings"
          queryParamsHandling="preserve"
          >config: custom</a
        >
      }
    </ng-template>

    <div class="lab-layout" [class.lab-layout--under]="inSettings()">
      <div class="lab-layout__grid">
        <!-- Under Settings it is only to be seen. -->
        <nav
          class="lab-nav"
          aria-label="Lab pages"
          [attr.inert]="inSettings() ? '' : null">
          <button
            #navToggle
            type="button"
            class="lab-nav__toggle"
            aria-controls="lab-nav-pages"
            [attr.aria-expanded]="navOpen()"
            (click)="navOpen.set(!navOpen())">
            <span aria-hidden="true">☰</span> Pages
            <span class="lab-nav__current"
              ><span aria-hidden="true">·</span> {{ current() }}</span
            >
          </button>
          <div
            id="lab-nav-pages"
            class="lab-nav__pages"
            [class.lab-nav__pages--open]="navOpen()">
            <div class="lab-area" role="group" aria-label="Lab area">
              <a
                class="lab-area__option"
                [class.lab-area__option--current]="area() === 'explore'"
                [attr.aria-current]="area() === 'explore' ? 'true' : null"
                [routerLink]="switchTo().explore"
                queryParamsHandling="preserve"
                >Explore</a
              >
              <a
                class="lab-area__option"
                [class.lab-area__option--current]="area() === 'workbench'"
                [attr.aria-current]="area() === 'workbench' ? 'true' : null"
                [routerLink]="switchTo().workbench"
                queryParamsHandling="preserve"
                >Workbench</a
              >
            </div>
            <p class="lab-area__about">{{ areaAbout() }}</p>
            @if (area() === 'explore') {
              <ul>
                <li>
                  <a
                    [routerLink]="start.path"
                    queryParamsHandling="preserve"
                    [class.active]="start.path === page()?.path"
                    [attr.aria-current]="
                      start.path === page()?.path ? 'page' : null
                    ">
                    <svg aria-hidden="true">
                      <use [attr.href]="'assets/lucide.svg#' + start.icon" />
                    </svg>
                    {{ start.label }}
                  </a>
                </li>
              </ul>
            }
            @for (group of groups(); track group.name) {
              <p class="lab-nav__group" [id]="'lab-nav-group-' + $index">
                {{ group.name }}
              </p>
              <ul [attr.aria-labelledby]="'lab-nav-group-' + $index">
                @for (item of group.pages; track item.path) {
                  <li>
                    <a
                      [routerLink]="item.path"
                      queryParamsHandling="preserve"
                      [class.active]="item.path === page()?.path"
                      [attr.aria-current]="
                        item.path === page()?.path ? 'page' : null
                      ">
                      <svg aria-hidden="true">
                        <use [attr.href]="'assets/lucide.svg#' + item.icon" />
                      </svg>
                      {{ item.short ?? item.label }}
                      @if (
                        item.path === 'scenarios' && live.phase() === 'running'
                      ) {
                        <span class="lab-nav__running"
                          ><span class="cps-sr-only"
                            >(one is running)</span
                          ></span
                        >
                      }
                    </a>
                  </li>
                }
              </ul>
            }
          </div>
        </nav>
        <!-- Settings has a main of its own, beside its list of sections. One
           outlet, either way, so moving into Settings doesn't build its page
           twice. -->
        <div
          [class.lab-main]="!inSettings()"
          [attr.role]="inSettings() ? null : 'main'">
          @if (area() === 'explore' && !inSettings()) {
            <lab-run-banner />
          }
          <router-outlet />
        </div>
      </div>
    </div>

    @if (area() === 'workbench') {
      <footer class="lab-status">
        <span
          title="Everything the mock dataplane received. RUM's own events — page views, timings, its session start — arrive while the page is idle, too."
          >RUM events: {{ wire.rum().length }}</span
        >
        <span title="The library's own events among them"
          >from the library: {{ wire.libraryEvents() }}</span
        >
        <span>batches: {{ wire.batches() }}</span>
        <span>logs: {{ wire.logs().length }}</span>
        <span
          class="lab-status__id"
          [title]="'session: ' + (identity().sessionId ?? '—')"
          >session: {{ identity().sessionId ?? '—' }}</span
        >
        <span
          class="lab-status__id"
          [title]="'user: ' + (identity().userId ?? '—')"
          >user: {{ identity().userId ?? '—' }}</span
        >
      </footer>
    }
  `
})
export class ShellComponent {
  protected readonly options = inject(LAB_OPTIONS);
  protected readonly customConfig = Object.keys(this.options.config).length > 0;
  protected readonly live = inject(LabLiveScenario);
  protected readonly wire = inject(LabWire);
  protected readonly inspector = inject(UwtEventInspectorService);
  /** Off, it can't open: its button leads to the setting that turns it on. */
  protected readonly inspectorOff = this.options.inspector === 'off';
  protected readonly identity = signal<{ sessionId?: string; userId?: string }>(
    {}
  );

  private readonly workbenchGroups = SHELL_GROUPS.map((name) => ({
    name,
    pages: SHELL_PAGES.filter((page) => page.group === name)
  }));

  /** Explore's start page, above its groups. */
  protected readonly start = EXPLORE_PAGES[0];

  private readonly exploreGroups = EXPLORE_GROUPS.map((name) => ({
    name,
    pages: EXPLORE_PAGES.filter((page) => page.group === name)
  }));

  protected readonly groups = computed(() =>
    this.area() === 'explore' ? this.exploreGroups : this.workbenchGroups
  );

  /** Who is signed in: their name, or their id when the lab doesn't know it. */
  protected readonly userName = computed(() => {
    const id = this.identity().userId;
    return id ? (LAB_USER_NAMES[id] ?? id) : 'Signed out';
  });

  protected readonly userTitle = computed(() =>
    this.identity().userId ? `Signed in as ${this.userName()}` : 'Signed out'
  );

  protected readonly hydrated = signal(false);
  protected readonly userMenuOpen = signal(false);
  private readonly userMenu = viewChild(CpsMenuComponent);

  /** Set as the menu opens, so it doesn't change while it closes. */
  protected readonly userChoices = signal<{
    header: string;
    items: CpsMenuItem[];
  }>({ header: '', items: [] });

  protected readonly settings = SHELL_SETTINGS;

  /** Whether the folded nav is open, on a narrow screen. */
  protected readonly navOpen = signal(false);
  /** Read from the address at first, so Settings is one from the start. */
  private readonly path = signal(
    (inject(DOCUMENT).location?.pathname ?? '').replace(/^\//, '')
  );

  /** Settings lies over the page it was opened from, and belongs to none. */
  protected readonly inSettings = computed(
    () => this.path().split('/')[0] === SHELL_SETTINGS.path
  );

  /** The lab page's path: under Settings, the one it leads back to. */
  private readonly pagePath = computed(() =>
    this.inSettings() ? this.returnPage.page().path : this.path()
  );

  /** The lab page shown, or under Settings. */
  protected readonly page = computed(
    () =>
      PAGES.find((page) => page.path === this.pagePath()) ??
      SHELL_PAGES.find((page) => page.path === this.pagePath().split('/')[0])
  );

  /** Explore, or the Workbench: the page's. */
  protected readonly area = computed(() =>
    /^explore(\/|$)/.test(this.pagePath()) ? 'explore' : 'workbench'
  );

  /**
   * Where the area switch leads: the other area's page on the same subject,
   * and the area's own start page from within it.
   */
  protected readonly switchTo = computed(() => {
    const counterpart = `/${this.page()?.counterpart ?? 'explore'}`;
    return this.area() === 'explore'
      ? { explore: '/explore', workbench: counterpart }
      : { explore: counterpart, workbench: '/' };
  });

  protected readonly areaAbout = computed(() =>
    this.area() === 'explore'
      ? 'What telemetry records, in plain words.'
      : "Every control, by the library's API."
  );

  protected readonly current = computed(() => this.page()?.label ?? '');

  private readonly credentials = inject(LabRumCredentialsProvider);
  protected readonly broker = computed(() =>
    inEffect(
      this.credentials.startup()?.mode,
      this.wire.polled() ? this.wire.brokerMode() : undefined
    )
  );

  protected readonly telemetries = computed(() => {
    const startup = this.credentials.startup();
    return inEffect(
      startup && labTelemetriesLabel(startup.telemetries),
      this.wire.polled() ? this.wire.telemetriesLabel() : undefined
    );
  });

  private readonly sink = inject(UwtTelemetrySink);
  private readonly document = inject(DOCUMENT);
  private readonly navToggle =
    viewChild<ElementRef<HTMLButtonElement>>('navToggle');

  private readonly gear =
    viewChild.required<ElementRef<HTMLButtonElement>>('gear');

  private readonly runSettings =
    viewChild<ElementRef<HTMLDetailsElement>>('runSettings');

  private readonly router = inject(Router);
  private readonly returnPage = inject(LabReturnPage);
  private readonly injector = inject(Injector);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    inject(LabLayout);
    // From the start, so Explore shows what pages sent before it opened.
    inject(LabActivity);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        const wasInSettings = this.inSettings();
        this.path.set(this.router.url.split(/[?#]/)[0].replace(/^\//, ''));
        this.navOpen.set(false);
        const page = this.page();
        const { setting } = this.returnPage.page();
        if (page && !this.inSettings()) {
          this.returnPage.set({ path: page.path, label: page.label });
          if (wasInSettings) {
            afterNextRender(() => this.focusWayIn(setting), {
              injector: this.injector
            });
          }
        } else if (!wasInSettings) {
          this.returnPage.set({
            ...this.returnPage.page(),
            setting: this.router.parseUrl(this.router.url).fragment ?? undefined
          });
        }
        // Its chips lead into Settings: it folds away once one is followed.
        this.runSettings()?.nativeElement.removeAttribute('open');
        if (this.browser) {
          this.document.cookie = `${AREA_COOKIE}=${this.area()}; path=/; max-age=31536000; samesite=lax`;
        }
      });

    const destroyRef = inject(DestroyRef);
    // In the browser only, like the wire's polling.
    afterNextRender(() => {
      // Hydrated: the page now answers clicks. The suite waits for this.
      this.hydrated.set(true);
      this.document.documentElement.setAttribute('data-lab-ready', '');
      const timer = setInterval(
        () =>
          this.identity.set({
            sessionId: this.sink.getSessionId(),
            userId: this.sink.getUserId()
          }),
        1000
      );
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  /**
   * Into Settings, at the section about the page shown, or out of it, back to
   * the page it was opened from.
   */
  protected async toggleSettings(): Promise<void> {
    const path = this.inSettings()
      ? this.returnPage.page().path
      : `${SHELL_SETTINGS.path}/${this.page()?.settings ?? ''}`;
    await this.router.navigate([`/${path}`], {
      queryParamsHandling: 'preserve'
    });
  }

  /**
   * Once Settings has closed, unless a link that led out of it has the focus:
   * to the link that opened it at a setting, the page's rather than the
   * header's when both lead there, or else to the gear.
   */
  private focusWayIn(setting?: string): void {
    const links = [
      ...this.document.querySelectorAll<HTMLElement>('[data-setting]')
    ].filter((link) => link.dataset.setting === setting);
    for (const way of [...links.reverse(), this.gear().nativeElement]) {
      if (this.document.activeElement === this.document.body) {
        // Does nothing on a hidden one, such as a folded chip.
        way.focus();
      }
    }
  }

  protected async toggleInspector(): Promise<void> {
    if (this.inspectorOff) {
      await this.router.navigate(['/settings/event-inspector'], {
        fragment: 'start.inspector',
        queryParamsHandling: 'preserve'
      });
    } else if (this.inspector.isOpen()) {
      this.inspector.close();
    } else {
      this.inspector.open();
    }
  }

  /** Offers whoever isn't signed in, and the page about it from elsewhere. */
  protected toggleUserMenu(event: Event): void {
    const current = this.identity().userId;
    const items: CpsMenuItem[] = [ANNA, BEN]
      .filter((id) => id !== current)
      .map((id) => ({
        title: `Sign in as ${LAB_USER_NAMES[id]}`,
        icon: 'user',
        action: () => this.setUser(id)
      }));
    if (current) {
      items.push({
        title: 'Sign out',
        icon: 'logout',
        action: () => this.setUser(undefined)
      });
    }
    if (this.path() !== 'identity') {
      items.push({
        title: 'More on Identity',
        icon: 'info-circle',
        // Not the item's own url, which would drop the settings in the address.
        action: () =>
          this.router.navigate(['/identity'], {
            queryParamsHandling: 'preserve'
          })
      });
    }
    this.userChoices.set({ header: this.userTitle(), items });
    this.userMenu()?.toggle(event);
  }

  private setUser(userId: string | undefined): void {
    this.sink.setUserId(userId);
    this.identity.set({
      sessionId: this.sink.getSessionId(),
      userId: this.sink.getUserId()
    });
  }

  /** Escape folds the open nav, back to its button. */
  protected closeNav(): void {
    const toggle = this.navToggle()?.nativeElement;
    if (this.navOpen() && toggle) {
      // Focus goes back to the toggle, unless it is in a field elsewhere:
      // Escape there is that field's.
      const focused = toggle.ownerDocument.activeElement;
      const elsewhere =
        !!focused &&
        focused !== toggle.ownerDocument.body &&
        !focused.closest('.lab-nav');
      this.navOpen.set(false);
      if (!elsewhere) {
        toggle.focus();
      }
    }
  }
}

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';
import {
  CpsAutocompleteComponent,
  CpsButtonComponent,
  CpsIconComponent,
  CpsSelectComponent
} from 'cps-ui-kit';
import { filter } from 'rxjs';
import { LabReturnPage } from '../../lab/lab-return-page';
import {
  LabSettingsDraft,
  labSettingId
} from '../../lab/lab-settings-draft.service';
import {
  LAB_SETTINGS_AREAS,
  LAB_SETTINGS_SECTIONS,
  labSettingName
} from '../../lab/lab-settings-fields';

/** The picker's value for the overview, which has no path of its own. */
const OVERVIEW = 'overview';

/** What to do with changes not applied when Settings closes. */
type LabAnswer = 'keep' | 'apply' | 'discard';

/** A section, or a setting in one, as the search finds it. */
interface LabSearchResult {
  label: string;
  /** Where it is, under its label. */
  info: string;
  /** What else it is found by: its name in the JSON, section and help. */
  alias: string;
  path: string;
  /** The setting's id, to show it; none for a section. */
  id?: string;
}

/** Each section, then its settings, as the search lists them. */
const SEARCHABLE: LabSearchResult[] = LAB_SETTINGS_SECTIONS.flatMap(
  (section) => [
    {
      label: section.label,
      info: `Section · ${section.area}`,
      alias: `${section.area} ${section.lead}`,
      path: section.path
    },
    ...section.fields.map((field) => {
      const name = labSettingName(field);
      return {
        label: field.label,
        info: name ? `${section.label} · ${name}` : section.label,
        alias: `${name} ${section.label} ${field.help}`,
        path: section.path,
        id: labSettingId(field)
      };
    })
  ]
);

/** The section an address is in: `logging` for `/settings/logging?…`. */
function sectionOf(url: string): string {
  return url.split(/[?#]/)[0].split('/')[2] || OVERVIEW;
}

/**
 * Settings, a sheet over the lab page it was opened from, with addresses of
 * its own: a bar that names it, finds a setting and leads back to that page,
 * then a list of its sections beside the one shown — a picker, when there's
 * no room for the list — and, while there are any, the changes not applied
 * yet, from every section, in a bar that applies them together.
 */
@Component({
  selector: 'lab-settings-page',
  imports: [
    CpsAutocompleteComponent,
    CpsButtonComponent,
    CpsIconComponent,
    CpsSelectComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet
  ],
  providers: [LabSettingsDraft],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'focusSearch($event)',
    // On the window, after the kit's own on the document: an Escape that
    // closed a list or a menu says so by then.
    '(window:keydown.escape)': 'closeOnEscape($event)'
  },
  template: `
    <!-- Closes it for the mouse; the button below does for everyone. -->
    <button
      type="button"
      class="lab-scrim"
      tabindex="-1"
      aria-hidden="true"
      (click)="close()"></button>
    <div class="lab-sheet">
      <div class="lab-sheet__bar">
        <p #title class="lab-sheet__title" tabindex="-1">
          <cps-icon icon="settings" size="1.375rem" />
          Settings
        </p>
        <!-- Wide enough for its results: the kit sizes them to the box. -->
        <cps-autocomplete
          class="lab-settings__search"
          ariaLabel="Find a setting"
          placeholder="Find a setting (press /)"
          prefixIcon="search"
          [options]="searchable"
          [returnObject]="true"
          optionLabel="label"
          optionInfo="info"
          [withOptionsAliases]="true"
          optionAlias="alias"
          [showChevron]="false"
          [hideDetails]="true"
          emptyMessage="No setting matches"
          width="100%"
          (valueChanged)="find($event)" />
        <div class="lab-sheet__end">
          <button type="button" class="lab-sheet__close" (click)="close()">
            <span class="lab-sheet__back"
              >Back to {{ returnPage().label }}</span
            >
            <cps-icon icon="close-x" size="1rem" />
          </button>
        </div>
      </div>

      <nav class="lab-settings__nav" aria-label="Settings sections">
        <ul>
          <li>
            <a
              routerLink="/settings"
              queryParamsHandling="preserve"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page"
              >Overview</a
            >
          </li>
        </ul>
        @for (area of areas; track area.name) {
          <p class="lab-settings__area" [id]="area.id">{{ area.name }}</p>
          <ul [attr.aria-labelledby]="area.id">
            @for (section of area.sections; track section.path) {
              <li>
                <a
                  [routerLink]="['/settings', section.path]"
                  queryParamsHandling="preserve"
                  routerLinkActive="active"
                  ariaCurrentWhenActive="page"
                  >{{ section.label }}
                  @if (notes().get(section.path); as note) {
                    <span class="cps-sr-only">({{ note }})</span>
                    <span class="lab-settings__marks" aria-hidden="true">
                      @if (counts().get(section.path); as count) {
                        <span class="lab-settings__count">{{ count }}</span>
                      }
                      @if (changed().has(section.path)) {
                        <span class="lab-settings__dot"></span>
                      }
                    </span>
                  }
                </a>
              </li>
            }
          </ul>
        }
      </nav>

      <div class="lab-settings__picker">
        <cps-select
          label="Section"
          [options]="picks"
          [returnObject]="false"
          [value]="current()"
          [hideDetails]="true"
          width="26rem"
          (valueChanged)="go($event)" />
      </div>

      <main class="lab-settings__content">
        <div class="lab-main lab-settings__section">
          <router-outlet />
        </div>

        @if (draft.changes(); as changes) {
          @if (changes.length) {
            <div
              class="lab-pending"
              role="region"
              aria-label="Changes not applied">
              <p class="lab-pending__summary">
                <span class="lab-settings__dot" aria-hidden="true"></span>
                <strong
                  >{{ changes.length }}
                  {{ changes.length === 1 ? 'change' : 'changes' }} not
                  applied</strong
                >
                <span class="lab-pending__list">{{ listed() }}</span>
              </p>
              <div class="lab-actions">
                @if (current() !== overview) {
                  <a
                    class="lab-pending__review"
                    routerLink="/settings"
                    queryParamsHandling="preserve"
                    >Review</a
                  >
                }
                <cps-button
                  label="Discard"
                  type="outlined"
                  (clicked)="draft.discard()" />
                <cps-button
                  label="Apply and reload"
                  (clicked)="draft.apply()" />
              </div>
              @for (problem of draft.problems(); track problem.section.path) {
                <p class="lab-pending__problem" role="alert">
                  <a
                    [routerLink]="['/settings', problem.section.path]"
                    queryParamsHandling="preserve"
                    >{{ problem.section.label }}</a
                  >: {{ problem.message }}
                </p>
              }
            </div>
          }
        }
      </main>
    </div>

    <!-- Escape closes it unanswered. Its close event comes late: open again
         by then, it isn't this question's. -->
    <dialog
      #question
      class="lab-question"
      aria-labelledby="lab-question-title"
      (close)="question.open || answer('keep')">
      <h2 id="lab-question-title">
        Close Settings with {{ draft.changes().length }}
        {{ draft.changes().length === 1 ? 'change' : 'changes' }} not applied?
      </h2>
      <p>{{ listed() }}</p>
      <div class="lab-actions">
        <cps-button label="Keep editing" (clicked)="answer('keep')" />
        <cps-button
          label="Apply and close"
          type="outlined"
          (clicked)="answer('apply')" />
        <cps-button
          label="Discard and close"
          type="outlined"
          (clicked)="answer('discard')" />
      </div>
    </dialog>
  `
})
export class SettingsPage {
  protected readonly draft = inject(LabSettingsDraft);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly search = viewChild.required(CpsAutocompleteComponent);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  private readonly question =
    viewChild.required<ElementRef<HTMLDialogElement>>('question');

  /** Passes the question's answer to the way out waiting for it. */
  private settle: (answer: LabAnswer) => void = () => undefined;

  private readonly document = inject(DOCUMENT);

  /** Where closing Settings leads: the lab page it was opened from. */
  protected readonly returnPage = inject(LabReturnPage).page;

  protected readonly overview = OVERVIEW;
  protected readonly searchable = SEARCHABLE;
  protected readonly areas = LAB_SETTINGS_AREAS.map((name) => ({
    name,
    id: `lab-settings-${name.toLowerCase().replace(/\W+/g, '-')}`,
    sections: LAB_SETTINGS_SECTIONS.filter((section) => section.area === name)
  }));

  protected readonly picks = [
    { label: 'Overview', value: OVERVIEW },
    ...LAB_SETTINGS_SECTIONS.map((section) => ({
      label: `${section.area} › ${section.label}`,
      value: section.path
    }))
  ];

  protected readonly current = signal(sectionOf(this.router.url));
  /** The sections with changes not applied. */
  protected readonly changed = computed(
    () => new Set(this.draft.changes().map((change) => change.section.path))
  );

  /** How many settings each section has other than the lab's defaults. */
  protected readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const { section } of this.draft.modified()) {
      counts.set(section.path, (counts.get(section.path) ?? 0) + 1);
    }
    return counts;
  });

  /** Each section's marks, as read out: `2 modified, changes not applied`. */
  protected readonly notes = computed(
    () =>
      new Map(
        LAB_SETTINGS_SECTIONS.map((section) => {
          const count = this.counts().get(section.path);
          const notes = [
            count && `${count} modified`,
            this.changed().has(section.path) && 'changes not applied'
          ].filter(Boolean);
          return [section.path, notes.join(', ')];
        })
      )
  );

  protected readonly listed = computed(() =>
    this.draft
      .changes()
      .map((change) => `${change.section.label} › ${change.label}`)
      .join(', ')
  );

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => this.current.set(sectionOf(this.router.url)));

    // A setting found through the address takes the focus itself.
    if (!this.router.parseUrl(this.router.url).fragment) {
      afterNextRender(() => this.title().nativeElement.focus());
    }
  }

  /** Back to the lab page Settings was opened from. */
  protected async close(): Promise<void> {
    await this.router.navigate([`/${this.returnPage().path}`], {
      queryParamsHandling: 'preserve'
    });
  }

  /**
   * Escape closes Settings, from the header too, unless it was for something
   * open in or over it. The Event Inspector, outside the lab's own page,
   * keeps its Escape to itself.
   */
  protected closeOnEscape(event: Event): void {
    const target = event.target;
    const here =
      target === this.document.body ||
      (target instanceof Element && !!target.closest('lab-root'));
    if (
      here &&
      !event.defaultPrevented &&
      !this.question().nativeElement.open
    ) {
      // Or the same Escape would close the question this may open.
      event.preventDefault();
      this.close();
    }
  }

  /**
   * Whether Settings may be left for `to`, however it is: asked first, when
   * that would drop changes not applied yet. Applying them reloads the lab,
   * there, so the router isn't to go.
   */
  mayLeave(to: string): boolean | Promise<boolean> {
    if (!this.draft.changes().length) {
      return true;
    }
    const question = this.question().nativeElement;
    if (!question.open) {
      question.showModal();
    }
    return new Promise((resolve) => {
      this.settle = (answer) => {
        if (answer === 'apply') {
          this.draft.apply(to.split(/[?#]/)[0]);
        }
        resolve(answer === 'discard');
      };
    });
  }

  protected answer(answer: LabAnswer): void {
    this.question().nativeElement.close();
    this.settle(answer);
  }

  protected async go(section: string): Promise<void> {
    await this.router.navigate(
      ['/settings', ...(section === OVERVIEW ? [] : [section])],
      { queryParamsHandling: 'preserve' }
    );
  }

  /** Goes to what the search found: its section, and the setting, shown there. */
  protected async find(result: LabSearchResult | undefined): Promise<void> {
    if (!result) {
      return;
    }
    // Empty again for the next search, which may find the same one.
    this.search().writeValue(undefined);
    await this.router.navigate(['/settings', result.path], {
      fragment: result.id,
      queryParamsHandling: 'preserve'
    });
  }

  /** `/`, outside a field: to the search, as on many sites. */
  protected focusSearch(event: KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (
      event.key !== '/' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      target?.closest('input, textarea, select, [contenteditable]')
    ) {
      return;
    }
    event.preventDefault();
    this.host.nativeElement
      .querySelector<HTMLInputElement>('.lab-settings__search input')
      ?.focus();
  }
}

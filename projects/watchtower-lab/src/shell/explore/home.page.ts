import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EXPLORE_GROUPS, EXPLORE_PAGES } from '../shell.config';

/** The logo's sand colour: lit, itself and shaded. */
const SAND = ['#ffcda5', '#ffb57b', '#cc9162'];

/** Explore's start page: what the lab shows, and its topics. */
@Component({
  selector: 'lab-explore-home-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page lab-explore-home">
      <div class="lab-hero">
        <!-- The mark of assets/logo/logo-stacked-light.svg, drawn here so that
          its parts can move, with a lower lid, for the whole eye it opens as,
          and copies of its arc, for the waves the tower sends. -->
        <svg class="lab-emblem" viewBox="0 0 256 256" aria-hidden="true">
          <defs>
            <radialGradient
              id="lab-emblem-disc"
              gradientUnits="userSpaceOnUse"
              cx="96"
              cy="70"
              r="230">
              <stop offset="0" stop-color="#b52759" />
              <stop offset="0.35" stop-color="#870a3c" />
              <stop offset="0.7" stop-color="#640032" />
              <stop offset="1" stop-color="#500a28" />
            </radialGradient>
            <linearGradient id="lab-emblem-rim" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#f48ca4" stop-opacity="0.55" />
              <stop offset="0.5" stop-color="#870a3c" stop-opacity="0" />
              <stop offset="1" stop-color="#280514" stop-opacity="0.6" />
            </linearGradient>
            @for (part of parts; track part.id) {
              <linearGradient
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2="0"
                [attr.id]="'lab-emblem-' + part.id"
                [attr.y1]="part.top"
                [attr.y2]="part.bottom">
                @for (color of part.colors; track $index) {
                  <stop [attr.offset]="$index / 2" [attr.stop-color]="color" />
                }
              </linearGradient>
            }
            <filter
              id="lab-emblem-shadow"
              x="-25%"
              y="-25%"
              width="150%"
              height="170%">
              <feDropShadow
                dx="0"
                dy="5"
                stdDeviation="4"
                flood-color="#200410"
                flood-opacity="0.55" />
            </filter>
          </defs>
          <circle cx="128" cy="128" r="128" fill="url(#lab-emblem-disc)" />
          <circle
            cx="128"
            cy="128"
            r="125"
            fill="none"
            stroke="url(#lab-emblem-rim)"
            stroke-width="6" />
          <g stroke="#ffb57b">
            @for (wave of [1, 2, 3]; track wave) {
              <path
                class="lab-emblem__wave"
                d="M99.63 75.84A36 36 0 0 1 156.37 75.84" />
            }
          </g>
          <g filter="url(#lab-emblem-shadow)">
            <circle
              class="lab-emblem__pupil"
              fill="url(#lab-emblem-pupil)"
              cx="128"
              cy="98"
              r="12" />
            <path
              class="lab-emblem__upper-lid"
              stroke="url(#lab-emblem-upper-lid)"
              d="M99.63 75.84A36 36 0 0 1 156.37 75.84" />
            <path
              class="lab-emblem__lower-lid"
              stroke="url(#lab-emblem-lower-lid)"
              d="M99.63 120.16A36 36 0 0 0 156.37 120.16" />
            <path
              class="lab-emblem__level"
              stroke="url(#lab-emblem-level-1)"
              d="M106 132H150" />
            <path
              class="lab-emblem__level"
              stroke="url(#lab-emblem-level-2)"
              d="M95 154H161" />
            <path
              class="lab-emblem__level"
              stroke="url(#lab-emblem-level-3)"
              d="M84 176H172" />
            <path
              class="lab-emblem__level"
              stroke="url(#lab-emblem-level-4)"
              d="M73 198H183" />
          </g>
        </svg>
        <div>
          <h1>Home</h1>
          <p>
            Watchtower Lab shows what the ui-watchtower library records about
            how an app is used, and what it keeps out. Each topic runs a small
            example and shows what was sent, step by step.
          </p>
        </div>
      </div>
      <ol class="lab-pipeline" aria-label="How an event travels">
        <li>Your app</li>
        <li>ui-watchtower times, counts and removes personal data</li>
        <li>AWS CloudWatch RUM receives it</li>
        <li>Your dashboards and queries</li>
      </ol>
      @for (group of groups; track group.name) {
        <h2>{{ group.name }}</h2>
        <ul class="lab-topics">
          @for (topic of group.topics; track topic.path) {
            <li>
              <a
                class="lab-topic-link"
                [routerLink]="'/' + topic.path"
                queryParamsHandling="preserve">
                <strong>{{ topic.short ?? topic.label }}</strong>
                <span>{{ topic.question }}</span>
              </a>
            </li>
          }
        </ul>
      }
      <p>
        To watch every event as it is sent, open the Event Inspector from the
        header: the same panel an app can add for its developers. The Workbench
        has every control the lab offers, by the library's API.
      </p>
    </section>
  `
})
export class ExploreHomePage {
  /** The logo's lit parts: where each one's light goes from and to. */
  protected readonly parts = [
    { id: 'pupil', top: 86, bottom: 110, colors: SAND },
    { id: 'upper-lid', top: 54, bottom: 83.84, colors: SAND },
    // Coloured in the styles, as it changes on its way to the tower.
    { id: 'lower-lid', top: 112.16, bottom: 142, colors: SAND },
    {
      id: 'level-1',
      top: 124,
      bottom: 140,
      colors: ['#f8706d', '#f52d28', '#c42420']
    },
    {
      id: 'level-2',
      top: 146,
      bottom: 162,
      colors: ['#fc8b66', '#fa551e', '#c84418']
    },
    {
      id: 'level-3',
      top: 168,
      bottom: 184,
      colors: ['#ffa35c', '#ff780f', '#cc600c']
    },
    { id: 'level-4', top: 190, bottom: 206, colors: SAND }
  ];

  protected readonly groups = EXPLORE_GROUPS.map((name) => ({
    name,
    topics: EXPLORE_PAGES.filter((page) => page.group === name)
  }));
}

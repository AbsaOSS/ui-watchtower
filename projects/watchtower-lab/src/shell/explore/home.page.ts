import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EXPLORE_GROUPS, EXPLORE_PAGES } from '../shell.config';

/** Explore's start page: what the lab shows, and its topics. */
@Component({
  selector: 'lab-explore-home-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lab-page lab-explore-home">
      <div class="lab-hero">
        <!-- assets/logo/logo-mark.svg, drawn here so that its parts can move,
          with a lower lid, for the whole eye it opens as, and copies of its
          arc, for the waves the tower sends. -->
        <svg class="lab-emblem" viewBox="0 0 256 256" aria-hidden="true">
          <defs>
            <linearGradient
              id="lab-emblem-disc"
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2="256"
              y2="256">
              <stop offset="0" stop-color="#870a3c" />
              <stop offset="0.5" stop-color="#640032" />
              <stop offset="1" stop-color="#500a28" />
            </linearGradient>
          </defs>
          <circle cx="128" cy="128" r="128" fill="url(#lab-emblem-disc)" />
          <g stroke="#ffb57b">
            @for (wave of [1, 2, 3]; track wave) {
              <path
                class="lab-emblem__wave"
                d="M99.63 75.84A36 36 0 0 1 156.37 75.84" />
            }
          </g>
          <g class="lab-emblem__eye">
            <g class="lab-emblem__blink">
              <circle fill="#ffb57b" cx="128" cy="98" r="12" />
              <path
                class="lab-emblem__upper-lid"
                stroke="#ffb57b"
                d="M99.63 75.84A36 36 0 0 1 156.37 75.84" />
              <path
                class="lab-emblem__lower-lid"
                stroke="#ffb57b"
                d="M99.63 120.16A36 36 0 0 0 156.37 120.16" />
            </g>
          </g>
          <path class="lab-emblem__level" stroke="#f52d28" d="M106 132H150" />
          <path class="lab-emblem__level" stroke="#fa551e" d="M95 154H161" />
          <path class="lab-emblem__level" stroke="#ff780f" d="M84 176H172" />
          <path class="lab-emblem__level" stroke="#ffb57b" d="M73 198H183" />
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
  protected readonly groups = EXPLORE_GROUPS.map((name) => ({
    name,
    topics: EXPLORE_PAGES.filter((page) => page.group === name)
  }));
}

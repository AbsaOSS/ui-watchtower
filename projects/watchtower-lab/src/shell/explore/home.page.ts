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
      <h1>Start here</h1>
      <p>
        Watchtower Lab shows what the ui-watchtower library records about how an
        app is used, and what it keeps out. Each topic runs a small example and
        shows what was sent, step by step.
      </p>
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

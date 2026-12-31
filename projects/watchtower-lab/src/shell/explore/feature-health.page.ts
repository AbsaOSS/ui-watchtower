import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subject, switchMap } from 'rxjs';
import {
  traceScenario,
  UwtScenarioTelemetryService,
  UwtTelemetryObservedEvent
} from '@absaoss-cps/ngx-ui-watchtower';
import { CpsButtonComponent } from 'cps-ui-kit';
import { LabTopicComponent } from '../../lab/lab-topic.component';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CODE = `const scenarios = inject(UwtScenarioTelemetryService);

const checkout = scenarios.start({ name: 'checkout' });
checkout.step('review-cart');
checkout.step('pay');
checkout.complete(); // or checkout.fail({ error }), checkout.cancel()

// Around a request: it settles with the request, and a newer search
// cancels the one before (switchMap).
http.get('/api/search').pipe(
  traceScenario(scenarios.start({ name: 'search' }))
);`;

/** Explore: scenarios, as the health of a feature: does it work, and how fast. */
@Component({
  selector: 'lab-feature-health-page',
  imports: [CpsButtonComponent, LabTopicComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lab-topic
      title="Feature health"
      lead="A scenario, in the library, times one task a user does, like checking out: its steps, how long it takes, and how it ends."
      [workbench]="{ path: 'scenarios', label: 'Scenarios' }"
      [match]="match"
      [features]="['scenarios']"
      [code]="code">
      <div class="lab-card">
        <h2>A checkout</h2>
        <p>Each button runs the checkout once, ending another way.</p>
        <div class="lab-actions">
          <cps-button label="Customer pays" (clicked)="pays()" />
          <cps-button
            label="Payment fails"
            type="outlined"
            (clicked)="fails()" />
          <cps-button
            label="Customer gives up"
            type="outlined"
            (clicked)="givesUp()" />
          <cps-button
            label="Takes too long"
            type="outlined"
            (clicked)="tooLong()" />
        </div>
        <p>
          Takes too long ends by itself after 2 seconds, as timed out.
          <a routerLink="/scenarios" queryParamsHandling="preserve"
            >Run one yourself, step by step</a
          >
        </p>
      </div>
      <div class="lab-card">
        <h2>A search box</h2>
        <p>
          Three quick searches: each one replaces the one before, so only the
          last completes. The others end as abandoned.
        </p>
        <div class="lab-actions">
          <cps-button label="Search three times" (clicked)="search()" />
        </div>
      </div>
    </lab-topic>
  `
})
export class FeatureHealthPage {
  protected readonly code = CODE;
  protected readonly match = (event: UwtTelemetryObservedEvent) =>
    event.kind === 'scenario';

  private readonly scenarios = inject(UwtScenarioTelemetryService);
  private readonly searches = new Subject<void>();

  constructor() {
    const http = inject(HttpClient);
    this.searches
      .pipe(
        switchMap(() =>
          http
            .get('/api/data', { params: { delay: 500 } })
            .pipe(traceScenario(this.scenarios.start({ name: 'search' })))
        ),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  protected async pays(): Promise<void> {
    const checkout = this.scenarios.start({ name: 'checkout' });
    checkout.step('review-cart');
    await wait(300);
    checkout.step('pay');
    await wait(400);
    checkout.step('confirm');
    await wait(100);
    checkout.complete();
  }

  protected fails(): void {
    const checkout = this.scenarios.start({ name: 'checkout' });
    checkout.step('pay');
    checkout.fail({
      error: new Error('The payment service is unavailable'),
      statusCode: 503
    });
  }

  protected givesUp(): void {
    const checkout = this.scenarios.start({ name: 'checkout' });
    checkout.step('review-cart');
    checkout.cancel({ reason: 'closed-the-cart' });
  }

  protected tooLong(): void {
    this.scenarios.start({ name: 'checkout', timeoutMs: 2000 }).step('pay');
  }

  protected search(): void {
    this.searches.next();
    this.searches.next();
    this.searches.next();
  }
}

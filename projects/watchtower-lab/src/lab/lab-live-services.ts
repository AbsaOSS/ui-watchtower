import { inject, Injectable } from '@angular/core';
import {
  UwtBITelemetryService,
  UwtLogger,
  UwtLoggerService,
  UwtScenarioTelemetryService
} from '@absaoss-cps/ngx-ui-watchtower';
import { LabRun } from './lab-run.service';

// The library's services as the pages inject them, by the library's own
// classes, and hold them. Each call goes to the service running at that
// moment, which starts again as its settings change.

type Public<T> = Pick<T, keyof T>;

@Injectable({ providedIn: 'root' })
export class LabBI implements Public<UwtBITelemetryService> {
  private readonly run = inject(LabRun);

  track(...event: Parameters<UwtBITelemetryService['track']>): void {
    this.run.bi.track(...event);
  }
}

@Injectable({ providedIn: 'root' })
export class LabLoggers implements Omit<
  Public<UwtLoggerService>,
  'ngOnDestroy'
> {
  private readonly run = inject(LabRun);

  query(filter?: Parameters<UwtLoggerService['query']>[0]) {
    return this.run.loggers.query(filter);
  }

  getLogger(name: Parameters<UwtLoggerService['getLogger']>[0]): UwtLogger {
    const logger = () => this.run.loggers.getLogger(name);
    return {
      log: (...record) => logger().log(...record),
      warn: (...record) => logger().warn(...record),
      error: (...record) => logger().error(...record)
    };
  }
}

/** Finds the scenarios started before a change too, until they end. */
@Injectable({ providedIn: 'root' })
export class LabScenarios implements Omit<
  Public<UwtScenarioTelemetryService>,
  'ngOnDestroy'
> {
  private readonly run = inject(LabRun);

  readonly settled$ = this.run.settled$.asObservable();

  start(options: Parameters<UwtScenarioTelemetryService['start']>[0]) {
    return this.run.scenarios.start(options);
  }

  getActive() {
    return this.run.allScenarios.flatMap((all) => all.getActive());
  }

  find(id: string) {
    return this.getActive().find((scenario) => scenario.id === id);
  }

  findByName(name: Parameters<UwtScenarioTelemetryService['findByName']>[0]) {
    return this.run.allScenarios.flatMap((all) => all.findByName(name));
  }

  findByNameAndId(
    name: Parameters<UwtScenarioTelemetryService['findByName']>[0],
    id: string
  ) {
    return this.findByName(name).find((scenario) => scenario.id === id);
  }
}

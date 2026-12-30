/**
 * @jest-environment jsdom
 */
import { UwtLogRecord } from '../../models/uwt-log.models/uwt-log.models';
import { UwtScenarioRecord } from '../../models/uwt-scenario.models/uwt-scenario.models';
import { UwtTelemetryObservedEvent } from '../../models/uwt-telemetry-monitor.models/uwt-telemetry-monitor.models';
import {
  UwtTelemetryError,
  UwtTelemetryMetadata
} from '../../models/uwt-telemetry-common.models/uwt-telemetry-common.models';
import {
  UwtLogApiProvider,
  UwtLogQuery
} from '../../providers/uwt-log-api.provider/uwt-log-api.provider';
import { UwtTelemetrySink } from '../../sinks/uwt-telemetry/uwt-telemetry-abstract.sink/uwt-telemetry-abstract.sink';
import { UWT_REDACTED } from '../../utils/uwt-telemetry-redact.util/uwt-telemetry-redact.util';
import * as uwtTelemetrySafeUtil from '../../utils/uwt-telemetry-safe.util/uwt-telemetry-safe.util';
import { UwtScenario } from '../../scenario/uwt-scenario/uwt-scenario';
import { UwtTelemetryMonitor } from '../uwt-telemetry-monitor/uwt-telemetry-monitor';
import {
  UwtTelemetry,
  UwtTelemetryOptions,
  uwtCreateTelemetry
} from './uwt-telemetry';

/** Keeps what the engine sends, so a test can assert on it. */
class RecordingSink extends UwtTelemetrySink {
  readonly events: { eventType: string; payload: Record<string, unknown> }[] =
    [];

  readonly errors: UwtTelemetryError[] = [];
  readonly flushes: (boolean | undefined)[] = [];
  userId: string | undefined;

  record(eventType: string, payload: object): void {
    this.events.push({
      eventType,
      payload: payload as Record<string, unknown>
    });
  }

  recordError(error: UwtTelemetryError, _meta?: UwtTelemetryMetadata): void {
    this.errors.push(error);
  }

  getSessionId(): string | undefined {
    return 'session-1';
  }

  setUserId(userId: string | undefined): void {
    this.userId = userId;
  }

  getUserId(): string | undefined {
    return this.userId;
  }

  flush(beacon?: boolean): void {
    this.flushes.push(beacon);
  }

  ofType(eventType: string): Record<string, unknown>[] {
    return this.events
      .filter((e) => e.eventType === eventType)
      .map((e) => e.payload);
  }
}

/** A log store kept in memory. */
class RecordingLogApi implements UwtLogApiProvider {
  readonly records: UwtLogRecord[] = [];
  flushCount = 0;

  send(record: UwtLogRecord): void {
    this.records.push(record);
  }

  query(filter: UwtLogQuery): Promise<UwtLogRecord[]> {
    return Promise.resolve(
      this.records.filter((r) => !filter.logger || r.logger === filter.logger)
    );
  }

  flush(): void {
    this.flushCount++;
  }
}

const identity = {
  application: 'cart',
  environment: 'test',
  version: '1.0.0',
  eventNamespace: 'com.cart'
};

function create(overrides: Partial<UwtTelemetryOptions> = {}) {
  const sink = new RecordingSink();
  const logApi = new RecordingLogApi();
  const telemetry = uwtCreateTelemetry({
    identity,
    destination: sink,
    logApi,
    scenarios: { defaultTimeoutMs: 0 },
    ...overrides
  });
  return { telemetry, sink, logApi };
}

describe('uwtCreateTelemetry', () => {
  let engines: { dispose(): void }[];

  beforeEach(() => {
    engines = [];
  });

  afterEach(() => {
    engines.forEach((engine) => engine.dispose());
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function engine(overrides: Partial<UwtTelemetryOptions> = {}) {
    const created = create(overrides);
    engines.push(created.telemetry);
    return created;
  }

  describe('scenarios', () => {
    it('should send a settled scenario to the destination, with its steps and identity', () => {
      const { telemetry, sink } = engine();

      telemetry.scenarios.start({ name: 'checkout' }).step('pay').complete();

      const [record] = sink.ofType('com.cart.scenario');
      expect(record).toMatchObject({
        scenarioName: 'checkout',
        status: 'success',
        application: 'cart',
        sessionId: 'session-1'
      });
      expect((record.steps as { name: string }[]).map((s) => s.name)).toEqual([
        'scenario-start',
        'pay',
        'scenario-end'
      ]);
    });

    it('should track what is in flight until it settles', () => {
      const { telemetry } = engine();

      const a = telemetry.scenarios.start({ name: 'checkout' });
      const b = telemetry.scenarios.start({ name: 'search' });
      expect(telemetry.scenarios.getActive()).toEqual([a, b]);
      expect(telemetry.scenarios.findByName('checkout')).toEqual([a]);
      expect(
        telemetry.scenarios.findByNameAndId('search', a.id)
      ).toBeUndefined();

      a.complete();
      expect(telemetry.scenarios.find(a.id)).toBeUndefined();
      expect(telemetry.scenarios.getActive()).toEqual([b]);
    });

    it('should give every settled listener one shared copy, so none can change what is sent', () => {
      const { telemetry, sink } = engine();
      const seen: UwtScenarioRecord[] = [];
      telemetry.scenarios.onSettled((record) => {
        seen.push(record);
        record.metadata = { tampered: true };
      });
      telemetry.scenarios.onSettled((record) => seen.push(record));

      telemetry.scenarios
        .start({ name: 'checkout' })
        .complete({ metadata: { real: true } });

      expect(seen).toHaveLength(2);
      expect(seen[0]).toBe(seen[1]);
      expect(sink.ofType('com.cart.scenario')[0].metadata).toEqual({
        real: true
      });
    });

    it('should keep calling other listeners when one throws, and report it', () => {
      const report = jest.fn();
      const { telemetry } = engine({ report });
      const seen: string[] = [];
      telemetry.scenarios.onSettled(() => {
        throw new Error('listener broke');
      });
      telemetry.scenarios.onSettled((record) => seen.push(record.scenarioName));

      expect(() =>
        telemetry.scenarios.start({ name: 'checkout' }).complete()
      ).not.toThrow();

      expect(seen).toEqual(['checkout']);
      expect(report).toHaveBeenCalledWith(
        'error',
        'scenarioTelemetry.notify failed',
        expect.any(Error)
      );
    });

    it('should stop calling a listener once it unsubscribes', () => {
      const { telemetry } = engine();
      const listener = jest.fn();
      const stop = telemetry.scenarios.onSettled(listener);

      stop();
      telemetry.scenarios.start({ name: 'checkout' }).complete();

      expect(listener).not.toHaveBeenCalled();
    });

    it('should settle a scenario that outlives its timeout, scheduling the timer through runOutside', () => {
      jest.useFakeTimers();
      let outside = 0;
      const runOutside = <T>(callback: () => T): T => {
        outside++;
        return callback();
      };
      const { telemetry, sink } = engine({
        runOutside,
        scenarios: { defaultTimeoutMs: 1_000 }
      });

      const scenario = telemetry.scenarios.start({ name: 'checkout' });
      expect(outside).toBe(1);

      jest.advanceTimersByTime(1_000);

      expect(scenario.status).toBe('timeout');
      expect(sink.ofType('com.cart.scenario')[0].status).toBe('timeout');
    });
  });

  describe('BI events', () => {
    it('should send an event, redacted, and collapse an identical one fired straight after', () => {
      const { telemetry, sink } = engine();

      telemetry.bi.track('export_clicked', { token: 'x', format: 'csv' });
      telemetry.bi.track('export_clicked', { token: 'x', format: 'csv' });

      const events = sink.ofType('com.cart.bi');
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        eventName: 'export_clicked',
        application: 'cart',
        metadata: { token: UWT_REDACTED, format: 'csv' }
      });
    });
  });

  describe('logging', () => {
    it('should send records at or above the floor, stamped and redacted', async () => {
      const { telemetry, logApi } = engine({
        logging: { minLevel: 'warn', levels: { audit: 'log' } }
      });

      telemetry.logging.getLogger('checkout').log('dropped');
      telemetry.logging
        .getLogger('checkout')
        .warn('Slow', { metadata: { token: 'x' } });
      telemetry.logging.getLogger('audit').log('kept');

      expect(logApi.records.map((r) => r.message)).toEqual(['Slow', 'kept']);
      expect(logApi.records[0]).toMatchObject({
        level: 'warn',
        logger: 'checkout',
        application: 'cart',
        environment: 'test',
        version: '1.0.0',
        sessionId: 'session-1',
        metadata: { token: UWT_REDACTED }
      });
      expect(await telemetry.logging.query({ logger: 'audit' })).toHaveLength(
        1
      );
    });

    it('should hand out the same logger for the same name', () => {
      const { telemetry } = engine();
      expect(telemetry.logging.getLogger('checkout')).toBe(
        telemetry.logging.getLogger('checkout')
      );
    });

    it('should mirror errors to the destination when asked', () => {
      const { telemetry, sink } = engine({
        logging: { mirrorErrorsToRum: true }
      });

      telemetry.logging.getLogger('checkout').error('Payment failed');

      expect(sink.errors).toEqual([
        expect.objectContaining({ message: 'Payment failed' })
      ]);
    });

    it('should read back nothing, rather than fail, from a store that throws', async () => {
      const { telemetry, logApi } = engine();
      jest.spyOn(logApi, 'query').mockImplementation(() => {
        throw new Error('store is down');
      });

      expect(await telemetry.logging.query()).toEqual([]);
    });
  });

  describe('a monitor', () => {
    it('should see each hand-off right after it, as handed over, with the mirrored error linked to its record', () => {
      const monitor = new UwtTelemetryMonitor();
      const seen: UwtTelemetryObservedEvent[] = [];
      monitor.subscribe((event) => seen.push(event));
      const { telemetry, sink, logApi } = engine({
        monitor,
        logging: { mirrorErrorsToRum: true }
      });

      telemetry.bi.track('export_clicked');
      telemetry.scenarios.start({ name: 'load' }).complete();
      telemetry.logging.getLogger('checkout').error('Payment failed');

      expect(seen.map((e) => [e.kind, e.destination])).toEqual([
        ['bi', 'sink'],
        ['scenario', 'sink'],
        ['log', 'log-provider'],
        ['error', 'sink']
      ]);
      expect(seen.every((e) => !e.origin.forwarded)).toBe(true);
      const [bi, scenario, log, error] = seen;
      expect(bi.payload).toEqual(sink.events[0].payload);
      expect(scenario.payload).toEqual(sink.events[1].payload);
      expect(log.payload).toEqual(logApi.records[0]);
      expect(error).toMatchObject({
        payload: sink.errors[0],
        relatedSequence: log.sequence
      });
    });
  });

  describe('configuration', () => {
    it('should apply redaction overrides to every concern', () => {
      const { telemetry, sink, logApi } = engine({
        redaction: { extraKeyPatterns: [/^internal/i] }
      });

      telemetry.bi.track('export_clicked', { internalRef: 'x' });
      telemetry.logging
        .getLogger('checkout')
        .warn('x', { metadata: { internalRef: 'x' } });

      expect(sink.ofType('com.cart.bi')[0].metadata).toEqual({
        internalRef: UWT_REDACTED
      });
      expect(logApi.records[0].metadata).toEqual({
        internalRef: UWT_REDACTED
      });
    });

    it('should turn off configurable redaction for one concern only', () => {
      const { telemetry, sink } = engine({
        bi: { redact: false },
        redaction: { scanValuePatterns: ['email'] }
      });

      telemetry.bi.track('export_clicked', { note: 'jane@example.com' });
      telemetry.scenarios
        .start({ name: 'checkout', metadata: { note: 'jane@example.com' } })
        .complete();

      expect(sink.ofType('com.cart.bi')[0].metadata).toEqual({
        note: 'jane@example.com'
      });
      expect(sink.ofType('com.cart.scenario')[0].metadata).toEqual({
        note: UWT_REDACTED
      });
    });

    it('should throw when the identity, destination or log store is missing', () => {
      expect(() =>
        uwtCreateTelemetry({} as unknown as UwtTelemetryOptions)
      ).toThrow(
        '[ui-watchtower] uwtCreateTelemetry needs identity.application, identity.environment, identity.version, destination, logApi'
      );
    });

    it('should throw for an identity without its environment and version, which every record carries', () => {
      expect(() =>
        create({
          identity: { application: 'cart' } as UwtTelemetryOptions['identity']
        })
      ).toThrow(
        '[ui-watchtower] uwtCreateTelemetry needs identity.environment, identity.version'
      );
    });
  });

  describe('failures', () => {
    it('should never let a broken destination reach the application, and report it', () => {
      const report = jest.fn();
      const { telemetry, sink } = engine({ report });
      jest.spyOn(sink, 'record').mockImplementation(() => {
        throw new Error('destination is down');
      });

      expect(() => {
        telemetry.scenarios.start({ name: 'checkout' }).complete();
        telemetry.bi.track('export_clicked');
      }).not.toThrow();

      expect(report).toHaveBeenCalledWith(
        'error',
        'scenario.success failed',
        expect.any(Error)
      );
      expect(report).toHaveBeenCalledWith(
        'error',
        'biTelemetry.track failed',
        expect.any(Error)
      );
    });

    it('should print nothing without a reporter', () => {
      const consoleError = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const { telemetry, sink } = engine();
      jest.spyOn(sink, 'record').mockImplementation(() => {
        throw new Error('destination is down');
      });

      telemetry.scenarios.start({ name: 'checkout' }).complete();

      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  describe('disabled', () => {
    it('should record, send, log and watch nothing', async () => {
      jest.useFakeTimers();
      const listen = jest.spyOn(document, 'addEventListener');
      const { telemetry, sink, logApi } = engine({
        enabled: false,
        scenarios: { defaultTimeoutMs: 1_000 }
      });

      const scenario = telemetry.scenarios.start({ name: 'checkout' });
      scenario.step('pay').complete();
      telemetry.bi.track('export_clicked');
      telemetry.logging.getLogger('checkout').error('x');
      telemetry.setUserId('user-1');
      telemetry.flush();

      expect(scenario.status).toBeUndefined();
      expect(sink.events).toEqual([]);
      expect(sink.userId).toBeUndefined();
      expect(sink.flushes).toEqual([]);
      expect(logApi.records).toEqual([]);
      expect(await telemetry.logging.query()).toEqual([]);
      expect(listen).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('a feature turned off', () => {
    /** Uses every feature once, the way application code does. */
    function useEverything(telemetry: UwtTelemetry): UwtScenario {
      const scenario = telemetry.scenarios.start({ name: 'checkout' });
      scenario.complete();
      telemetry.bi.track('export_clicked');
      telemetry.logging.getLogger('checkout').error('Payment failed');
      return scenario;
    }

    it.each<[string, Partial<UwtTelemetryOptions>, Record<string, number>]>([
      [
        'scenarios',
        { scenarios: { enabled: false } },
        { scenarios: 0, bi: 1, logs: 1 }
      ],
      [
        'BI events',
        { bi: { enabled: false } },
        { scenarios: 1, bi: 0, logs: 1 }
      ],
      [
        'logging',
        { logging: { enabled: false, mirrorErrorsToRum: true } },
        { scenarios: 1, bi: 1, logs: 0 }
      ]
    ])(
      'should leave %s inert and the other features working',
      (_, overrides, sent) => {
        const { telemetry, sink, logApi } = engine(overrides);

        useEverything(telemetry);

        expect({
          scenarios: sink.ofType('com.cart.scenario').length,
          bi: sink.ofType('com.cart.bi').length,
          logs: logApi.records.length + sink.errors.length
        }).toEqual(sent);
      }
    );

    it('should send nothing and watch no page with every feature off, but still pass the user and flushes on', async () => {
      jest.useFakeTimers();
      const onWindow = jest.spyOn(window, 'addEventListener');
      const onDocument = jest.spyOn(document, 'addEventListener');
      const { telemetry, sink, logApi } = engine({
        scenarios: { enabled: false, defaultTimeoutMs: 1_000 },
        bi: { enabled: false },
        logging: { enabled: false }
      });
      logApi.records.push({
        timestamp: '2026-01-01T00:00:00.000Z',
        level: 'log',
        message: 'stored earlier',
        logger: 'checkout',
        application: 'cart',
        environment: 'test',
        version: '1.0.0'
      });

      const scenario = useEverything(telemetry);
      telemetry.setUserId('user-1');
      telemetry.flush(true);

      expect(scenario.status).toBeUndefined();
      expect(sink.events).toEqual([]);
      expect(sink.errors).toEqual([]);
      expect(logApi.records).toHaveLength(1);
      expect(await telemetry.logging.query()).toEqual([]);
      expect(sink.userId).toBe('user-1');
      expect(sink.flushes).toEqual([true]);
      expect(onWindow).not.toHaveBeenCalled();
      expect(onDocument).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('should leave every feature off while the engine is off, whatever the feature says', () => {
      const { telemetry, sink, logApi } = engine({
        enabled: false,
        scenarios: { enabled: true },
        bi: { enabled: true },
        logging: { enabled: true }
      });

      useEverything(telemetry);

      expect(sink.events).toEqual([]);
      expect(logApi.records).toEqual([]);
    });
  });

  describe('the page', () => {
    function hide(state: 'hidden' | 'visible'): void {
      jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    }

    it('should settle what is in flight as abandoned, and flush, when the page goes away', () => {
      const { telemetry, sink, logApi } = engine();
      const scenario = telemetry.scenarios.start({ name: 'checkout' });

      window.dispatchEvent(new Event('pagehide'));

      expect(scenario.status).toBe('abandoned');
      expect(sink.ofType('com.cart.scenario')).toEqual([
        expect.objectContaining({
          reason: 'page-hidden',
          metadata: { abandonedBy: 'page-hidden' }
        })
      ]);
      expect(sink.flushes).toEqual([true]);
      expect(logApi.flushCount).toBe(1);
    });

    it('should flush, without settling, when the page is hidden', () => {
      const { telemetry, sink, logApi } = engine();
      const scenario = telemetry.scenarios.start({ name: 'checkout' });

      hide('hidden');

      expect(scenario.isSettled).toBe(false);
      expect(sink.flushes).toEqual([true]);
      expect(logApi.flushCount).toBe(1);
    });

    it('should watch no page given null', () => {
      const { telemetry, sink } = engine({ document: null });
      const scenario = telemetry.scenarios.start({ name: 'checkout' });

      window.dispatchEvent(new Event('pagehide'));
      hide('hidden');

      expect(scenario.isSettled).toBe(false);
      expect(sink.flushes).toEqual([]);
    });
  });

  describe('setUserId and flush', () => {
    it('should pass the user to the destination, and flush it and the log store', () => {
      const { telemetry, sink, logApi } = engine();

      telemetry.setUserId('user-1');
      telemetry.flush(true);

      expect(sink.userId).toBe('user-1');
      expect(sink.flushes).toEqual([true]);
      expect(logApi.flushCount).toBe(1);
    });
  });

  describe('dispose', () => {
    it('should settle what is in flight as abandoned, flush once, and stop watching the page', () => {
      jest.useFakeTimers();
      const { telemetry, sink, logApi } = engine({
        scenarios: { defaultTimeoutMs: 60_000 }
      });
      const scenario = telemetry.scenarios.start({ name: 'checkout' });
      expect(jest.getTimerCount()).toBe(1);

      telemetry.dispose();
      telemetry.dispose();

      expect(scenario.status).toBe('abandoned');
      expect(sink.flushes).toEqual([true]);
      expect(logApi.flushCount).toBe(1);
      expect(jest.getTimerCount()).toBe(0);

      window.dispatchEvent(new Event('pagehide'));
      expect(sink.flushes).toEqual([true]);
      expect(logApi.flushCount).toBe(1);
    });

    it('should record disposal, not a page hide, as the cause', () => {
      const { telemetry, sink } = engine();
      telemetry.scenarios.start({ name: 'checkout' });

      telemetry.dispose();

      expect(sink.ofType('com.cart.scenario')).toEqual([
        expect.objectContaining({
          status: 'abandoned',
          reason: 'disposed',
          metadata: { abandonedBy: 'disposed' }
        })
      ]);
    });

    it('should change nothing else afterwards: BI events, the user and flushes still reach the destination', () => {
      const { telemetry, sink } = engine();
      telemetry.dispose();
      const flushedByDispose = sink.flushes.length;

      telemetry.bi.track('export_clicked');
      telemetry.setUserId('user-1');
      telemetry.flush(false);

      expect(sink.ofType('com.cart.bi')).toEqual([
        expect.objectContaining({ eventName: 'export_clicked' })
      ]);
      expect(sink.userId).toBe('user-1');
      expect(sink.flushes.slice(flushedByDispose)).toEqual([false]);
    });

    it('should forget the listeners it had, and watch the page no more', () => {
      const listener = jest.fn();
      const { telemetry, sink } = engine();
      telemetry.scenarios.onSettled(listener);
      const flushesBefore = sink.flushes.length;

      telemetry.dispose();
      window.dispatchEvent(new Event('pagehide'));
      telemetry.scenarios.start({ name: 'checkout' }).complete();

      expect(sink.flushes).toHaveLength(flushesBefore + 1); // dispose's own
      expect(listener).not.toHaveBeenCalled();
    });

    it('should treat a scenario started afterwards as a normal one: recorded when ended', () => {
      const { telemetry, sink } = engine();
      telemetry.dispose();

      telemetry.scenarios.start({ name: 'checkout' }).complete();

      expect(sink.ofType('com.cart.scenario')).toEqual([
        expect.objectContaining({ scenarioName: 'checkout', status: 'success' })
      ]);
    });

    it('should time out a scenario started afterwards and never ended, as any other', () => {
      jest.useFakeTimers();
      const { telemetry, sink } = engine({
        scenarios: { defaultTimeoutMs: 5_000 }
      });
      telemetry.dispose();

      telemetry.scenarios.start({ name: 'checkout' });
      jest.advanceTimersByTime(5_000);

      expect(sink.ofType('com.cart.scenario')).toEqual([
        expect.objectContaining({ scenarioName: 'checkout', status: 'timeout' })
      ]);
    });

    it("should keep loggers writing to the log store afterwards: it is the application's, and holds no resource", async () => {
      const { telemetry, logApi } = engine();
      const logger = telemetry.logging.getLogger('checkout');

      telemetry.dispose();
      logger.error('late');

      expect(logApi.records.map((r) => r.message)).toEqual(['late']);
      await expect(telemetry.logging.query({})).resolves.toHaveLength(1);
    });

    it('should dispose each concern only once', () => {
      const { telemetry, logApi } = engine();

      telemetry.logging.dispose();
      telemetry.logging.dispose();
      telemetry.scenarios.dispose();
      telemetry.scenarios.dispose();

      expect(logApi.flushCount).toBe(1);
    });
  });

  describe('BI event details', () => {
    it('should drop an event without a name', () => {
      const { telemetry, sink } = engine();

      telemetry.bi.track('' as never);

      expect(sink.events).toEqual([]);
    });

    it('should write events to the console under debugBI', () => {
      localStorage.setItem('debugBI', 'true');
      const log = jest.spyOn(console, 'log').mockImplementation(() => {});
      const { telemetry } = engine();

      telemetry.bi.track('export_clicked');

      expect(log).toHaveBeenCalledWith(
        '[cart][bi] export_clicked -> com.cart.bi',
        expect.objectContaining({ eventName: 'export_clicked' })
      );
      localStorage.removeItem('debugBI');
    });

    it('should forget expired events first, then the oldest, once it remembers dedupMaxKeys', () => {
      jest.useFakeTimers();
      const { telemetry, sink } = engine({
        bi: { dedupWindowMs: 1000, dedupMaxKeys: 2 }
      });
      const track = (name: string) => telemetry.bi.track(name as never);

      track('a');
      track('b');
      jest.advanceTimersByTime(1001);
      track('c'); // a and b have expired: forgotten
      track('d');
      track('e'); // nothing expired: c, the oldest, is forgotten
      track('d'); // still remembered: a duplicate
      track('c'); // forgotten, so recorded again

      expect(sink.events.map((e) => e.payload.eventName)).toEqual([
        'a',
        'b',
        'c',
        'd',
        'e',
        'c'
      ]);
    });
  });

  describe('logging details', () => {
    it('should hand out a logger that does nothing while off', () => {
      const { telemetry, logApi } = engine({ enabled: false });
      const logger = telemetry.logging.getLogger('checkout');

      logger.log('a');
      logger.warn('b');
      logger.error('c');

      expect(logApi.records).toEqual([]);
    });

    it('should write records to the console under debugLogger, with logger, context and correlation id', () => {
      localStorage.setItem('debugLogger', 'true');
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { telemetry } = engine();

      telemetry.logging
        .getLogger('checkout')
        .warn('Slow payment', { context: 'pay', correlationId: 'sc-1' });

      expect(warn).toHaveBeenCalledWith(
        '[cart][checkout][pay] Slow payment (sc-1)',
        expect.objectContaining({ message: 'Slow payment' })
      );
      localStorage.removeItem('debugLogger');
    });
  });

  describe('scenario details', () => {
    it('should report a suspicious number of scenarios in flight', () => {
      const report = jest.fn();
      const { telemetry } = engine({ report });

      for (let i = 0; i <= 50; i++) {
        telemetry.scenarios.start({ name: 'checkout' });
      }

      expect(report).toHaveBeenCalledWith(
        'warn',
        expect.stringContaining('High number of active scenarios (51)')
      );
    });

    it('should call no listener, and report, when a record cannot be copied for them', () => {
      const report = jest.fn();
      const listener = jest.fn();
      const { telemetry, sink } = engine({ report });
      telemetry.scenarios.onSettled(listener);
      const copy = uwtTelemetrySafeUtil.uwtDeepClone;
      jest
        .spyOn(uwtTelemetrySafeUtil, 'uwtDeepClone')
        .mockImplementation((value) => {
          if ((value as { scenarioName?: unknown })?.scenarioName) {
            throw new Error('cannot copy');
          }
          return copy(value);
        });

      telemetry.scenarios.start({ name: 'checkout' }).complete();

      expect(listener).not.toHaveBeenCalled();
      expect(sink.events).toHaveLength(1);
      expect(report).toHaveBeenCalledWith(
        'error',
        'scenarioTelemetry.notify failed',
        expect.any(Error)
      );
    });
  });
});

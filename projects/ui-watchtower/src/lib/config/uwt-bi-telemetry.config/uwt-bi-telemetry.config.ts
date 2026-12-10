/**
 * Business and UX event tracking configuration.
 *
 * @group Interfaces
 */
export interface UwtBITelemetryConfig {
  /**
   * `false` turns BI events off while the destination keeps running:
   * `track()` sends nothing. On when absent. The engine's own
   * `enabled: false` turns everything off, this included.
   */
  enabled?: boolean;

  /** Milliseconds within which an identical event is treated as a double-fire. */
  dedupWindowMs: number;

  /**
   * Distinct event keys tracked before expired ones are swept.
   *
   * Keyed per `eventName|scenarioId|feature|metadata`, which
   * grows unbounded over a long session without this cap.
   */
  dedupMaxKeys: number;

  /**
   * Whether redaction runs on BI events. On by default. Turning it off
   * skips only the *configurable* PII scrubbing (`extraKeyPatterns`,
   * value-pattern scanning, URL-query stripping) — the built-in credential
   * denylist, size caps, error normalization and any
   * `UwtRedactConfig.extraValueTransforms` still apply; see
   * {@link uwtRedactConfigFor}.
   */
  redact: boolean;
}

/** Default BI event tracking settings. */
export const UWT_DEFAULT_BI_TELEMETRY_CONFIG: UwtBITelemetryConfig = {
  dedupWindowMs: 400,
  dedupMaxKeys: 100,
  redact: true
};

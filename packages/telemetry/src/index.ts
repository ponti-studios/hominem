/**
 * Client-safe telemetry surface: pure logger, log message constants, and tracing helpers.
 * Omiro imports this root on React Native. Node OTLP setup lives in `@hominem/telemetry/node`
 * and stays server-only; apps must not import it (enforced by scripts/check-workspace-boundaries).
 */
export { LOG_MESSAGES, type LogMessage } from './log-messages.js';
export { logger, setTelemetryLogSink } from './logger.js';
export { getTelemetryMeter, getTelemetryTracer, recordTelemetryException } from './tracing.js';

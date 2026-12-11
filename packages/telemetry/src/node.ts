/**
 * Telemetry contract. Two production surfaces with different jobs: New Relic holds API and worker
 * traces, metrics and privacy-filtered application logs, plus Omiro mobile errors; Fly holds the
 * complete container stdout/stderr (`fly logs`, short buffer). New Relic is not a raw Fly drain,
 * so dependency stdout is visible only through `fly logs` while it is still buffered. Never put
 * OTLP or New Relic user API credentials in a web or mobile bundle.
 *
 * Export is OTLP: the SDK appends /v1/traces and /v1/metrics to OTEL_EXPORTER_OTLP_ENDPOINT; logs
 * use the separate OTEL_EXPORTER_OTLP_LOGS_ENDPOINT and _HEADERS, falling back to the generic pair
 * for local development. Sampling is a 10% parent-based ratio by default (OTEL_TRACES_SAMPLER_ARG):
 * children inherit the root decision so traces stay whole, and child spans are never force-sampled.
 * Metrics and structured error logs are unsampled. Check the `telemetry_initialized` log after a
 * deploy for the effective ratio. Trace counts are sampled, so use metrics and the usage database
 * for complete volume and billing numbers.
 *
 * Keep it bounded and privacy-safe. Never record prompts, model output, message content, email
 * addresses, user, message or generation IDs, provider URLs, authorization data or provider error
 * bodies in span attributes or exported log bodies. Every event through the shared logger is
 * exported with a stable event name (free text becomes a generic one) and only allowlisted bounded
 * scalars: method, route template, status, queue, duration, outcome, error type. Unmatched paths
 * get a static label, other paths lose query strings and ID-like segments, and error messages,
 * stacks, job IDs and arbitrary payloads are dropped. Exported values must be added to the shared
 * failure type schema and the allowlist below; never derive them from error messages.
 *
 * Errors. Request middleware assigns x-request-id, returns it and puts it on the HTTP span (it is
 * not exported to New Relic). Route and shared-handler code must log the original error before
 * turning it into a client response, or a generic 4xx bypasses the global Hono handler. Each
 * record carries a stable event name (`api_request_failed`, `file_processing_failed`,
 * `embedding_generation_failed`), a failure category, route template, status, trace context, the
 * component and stage, bounded provider metadata, `retryable` and `sideEffectCommitted`. `code`
 * is the broad HTTP/service class; `failureType` is the specific cause (`note.not_found`,
 * `note.reference_unavailable`, `chat.message.not_found`). Do not use the final HTTP status as
 * the category: separate client input, unsupported capability, planner validation, provider,
 * runtime/tool, storage and cancellation. Triage by service.name and deployment.environment.name,
 * then failureType or log.event, then trace.id.
 *
 * Spans worth knowing: `chat.generation` (execution through persistence and post-commit effects;
 * kind, outcome, duration, time to first token and first tool call, tool count, token counts),
 * `chat.speech` (provider wait, first audio byte, usage) and `speech.reconciliation` with
 * `speech.reconciliation.pricing` and `speech.reconciliation.outcome`. Omiro's New Relic agent
 * captures native crashes, unhandled JS errors and every network request, so keep user data and
 * provider bodies out of error messages. Request URLs include record IDs; response bodies are not
 * captured.
 *
 * Runbook (live logs, New Relic navigation, dashboards, alerts, local Jaeger loop, post-deploy
 * check): the `hominem-observability` skill.
 */
import { context, metrics, propagation, trace } from '@opentelemetry/api';
import { logs, type LogAttributes } from '@opentelemetry/api-logs';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import {
  BatchSpanProcessor,
  ParentBasedSampler,
  TraceIdRatioBasedSampler,
  TracerProvider,
} from '@opentelemetry/sdk-trace';

import { logger, setTelemetryLogSink } from './logger.js';

type TelemetryConfig = {
  serviceName: string;
  serviceVersion: string;
  environment: string;
  otlpEndpoint?: string;
  otlpProtocol?: string;
  samplingRatio?: number;
  otlpHeaders?: Record<string, string>;
  otlpLogsEndpoint?: string;
  otlpLogsHeaders?: Record<string, string>;
};

const OTEL_LOG_PREFIXES = [
  'chat_speech_',
  'speech_',
  '[speech-usage]',
  'http_request_',
  'api_request_',
  'chat_generation_',
  'chat_http_',
  'chat_tool_',
  'file_',
  'embedding_',
  'resume_',
  'generation_notify_',
  'mcp_',
  'image_',
  'ai_',
  'airport_',
  'chat_file_',
  'thames_',
  'credential_',
  'credit_',
  'health_',
  'worker_',
  'queue_',
  'ai_usage_',
  'telemetry_',
];
const OTEL_LOG_ATTRIBUTES = new Set([
  'audioBytes',
  'attempts',
  'characterCount',
  'durationMs',
  'error_name',
  'error.type',
  'failureCategory',
  'failureType',
  'failureStage',
  'operation',
  'retryable',
  'sideEffectCommitted',
  'errorCategory',
  'tool',
  'httpStatus',
  'httpRoute',
  'outcome',
  'path',
  'method',
  'queue',
  'status',
  'statusCode',
  'serviceName',
  'serviceVersion',
  'samplingRatio',
  'terminal',
  'providerReadyDurationMs',
  'sessionDurationMs',
  'timeToFirstAudioByteMs',
  'totalTokens',
  'usageAvailable',
]);

function withPath(endpoint: string, path: string) {
  return endpoint.endsWith(path) ? endpoint : `${endpoint.replace(/\/$/, '')}${path}`;
}

function isExportableLog(message: string) {
  return OTEL_LOG_PREFIXES.some((prefix) => message.startsWith(prefix));
}

function safeEventName(message: string) {
  return /^[a-z][a-z0-9_.:-]{0,127}$/.test(message) ? message : 'application_log';
}

function safeLogValue(key: string, value: string | number | boolean) {
  if (!['path', 'httpRoute'].includes(key) || typeof value !== 'string') return value;

  return value
    .split('?')[0]
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id')
    .replace(/\/[A-Za-z0-9_-]{24,}(?=\/|$)/g, '/:id')
    .replace(/\/\d{4,}(?=\/|$)/g, '/:id');
}

let exportFailureGuardInstalled = false;

// The OTLP http exporter throws its OTLPExporterError (e.g. a 403 for a bad key) from a
// response handler, where nothing can catch it, so Node treats it as an uncaught exception
// and kills the process. Telemetry must never take the service down: log the failure and
// carry on. Anything else still crashes, as it would without this handler.
function installExportFailureGuard() {
  if (exportFailureGuardInstalled) return;
  exportFailureGuardInstalled = true;
  process.on('uncaughtException', (error) => {
    if (error instanceof Error && error.name === 'OTLPExporterError') {
      logger.warn('telemetry_export_failed', { error_name: error.name, status: error.message });
      return;
    }
    console.error(error);
    process.exit(1);
  });
}

export function initTelemetry(config: TelemetryConfig) {
  const logsEndpoint = config.otlpLogsEndpoint ?? config.otlpEndpoint;
  if (!config.otlpEndpoint && !logsEndpoint) {
    setTelemetryLogSink(null);
    logger.info('telemetry_initialized', {
      serviceName: config.serviceName,
      serviceVersion: config.serviceVersion,
      environment: config.environment,
      otlpEnabled: false,
      samplingRatio: config.samplingRatio,
    });

    return {
      shutdown: () => Promise.resolve(),
    };
  }

  installExportFailureGuard();

  const resource = resourceFromAttributes({
    'service.name': config.serviceName,
    'service.version': config.serviceVersion,
    'deployment.environment.name': config.environment,
  });
  const headers = config.otlpHeaders ?? {};
  const exportAllLogs = Boolean(config.otlpLogsEndpoint);
  const tracerProvider = config.otlpEndpoint
    ? new TracerProvider({
        resource,
        sampler: new ParentBasedSampler({
          root: new TraceIdRatioBasedSampler(Math.min(1, Math.max(0, config.samplingRatio ?? 0.1))),
        }),
        spanProcessors: [
          new BatchSpanProcessor({
            exporter: new OTLPTraceExporter({
              url: withPath(config.otlpEndpoint, '/v1/traces'),
              headers,
            }),
          }),
        ],
      })
    : null;
  if (tracerProvider) {
    // sdk-trace 3.0 no longer registers globals for us (NodeTracerProvider.register is gone)
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
    trace.setGlobalTracerProvider(tracerProvider);
  }

  const meterProvider = config.otlpEndpoint
    ? new MeterProvider({
        resource,
        readers: [
          new PeriodicExportingMetricReader({
            exporter: new OTLPMetricExporter({
              url: withPath(config.otlpEndpoint, '/v1/metrics'),
              headers,
            }),
          }),
        ],
      })
    : null;
  if (meterProvider) metrics.setGlobalMeterProvider(meterProvider);

  const loggerProvider = logsEndpoint
    ? new LoggerProvider({
        resource,
        processors: [
          new BatchLogRecordProcessor({
            exporter: new OTLPLogExporter({
              url: withPath(logsEndpoint, '/v1/logs'),
              headers: config.otlpLogsHeaders ?? headers,
            }),
          }),
        ],
      })
    : null;
  if (loggerProvider) logs.setGlobalLoggerProvider(loggerProvider);
  const otelLogger = loggerProvider?.getLogger(config.serviceName, config.serviceVersion);
  setTelemetryLogSink((level, message, data) => {
    if (!otelLogger || (!exportAllLogs && !isExportableLog(message))) return;

    const eventName = safeEventName(message);
    const attributes: LogAttributes = { 'log.event': eventName, 'log.level': level };
    for (const [key, value] of Object.entries(data ?? {})) {
      if (
        OTEL_LOG_ATTRIBUTES.has(key) &&
        (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      ) {
        attributes[key] = safeLogValue(key, value);
      }
    }
    otelLogger.emit({
      eventName,
      severityText: level.toUpperCase(),
      body: eventName,
      attributes,
    });
  });

  logger.info('telemetry_initialized', {
    serviceName: config.serviceName,
    serviceVersion: config.serviceVersion,
    environment: config.environment,
    otlpEnabled: true,
    allApplicationLogsExported: exportAllLogs,
    otlpProtocol: config.otlpProtocol,
    samplingRatio: config.samplingRatio,
  });

  return {
    shutdown: async () => {
      setTelemetryLogSink(null);
      await Promise.all([
        ...(tracerProvider ? [tracerProvider.shutdown()] : []),
        ...(meterProvider ? [meterProvider.shutdown()] : []),
        ...(loggerProvider ? [loggerProvider.shutdown()] : []),
      ]);
    },
  };
}

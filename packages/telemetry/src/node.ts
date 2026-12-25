// Keep telemetry privacy-safe: never put OTLP/New Relic credentials in web/mobile bundles or log prompts, messages, emails, user IDs or provider bodies.
import { context, metrics, propagation, trace, type Meter } from '@opentelemetry/api';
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
  'auth_',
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
  'returnHost',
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

// Fly only charts whole-machine memory, so these show what the Node process itself is holding.
function observeProcessMemory(meter: Meter) {
  const gauges = [
    ['process.memory.usage', 'rss'],
    ['nodejs.memory.heap_used', 'heapUsed'],
    ['nodejs.memory.heap_total', 'heapTotal'],
    ['nodejs.memory.external', 'external'],
  ] as const;

  for (const [name, field] of gauges) {
    meter
      .createObservableGauge(name, { unit: 'By' })
      .addCallback((result) => result.observe(process.memoryUsage()[field]));
  }
}

let exportFailureGuardInstalled = false;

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
  if (meterProvider) {
    metrics.setGlobalMeterProvider(meterProvider);
    observeProcessMemory(meterProvider.getMeter(config.serviceName, config.serviceVersion));
  }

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

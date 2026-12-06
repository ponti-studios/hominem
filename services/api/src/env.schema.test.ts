import { describe, expect, it } from 'vitest';

import { apiSchema } from './env.schema';

describe('apiSchema OTLP logs endpoint', () => {
  it('treats an empty sample value as unset', () => {
    expect(apiSchema.shape.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT.parse('')).toBeUndefined();
  });

  it('accepts a configured URL', () => {
    expect(
      apiSchema.shape.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT.parse(
        'https://telemetry.example.test:4318/v1/logs',
      ),
    ).toBe('https://telemetry.example.test:4318/v1/logs');
  });
});

describe('apiSchema scripted AI toggle', () => {
  it('reads USE_SCRIPTED_AI as a boolean string, defaulting to off', () => {
    expect(apiSchema.shape.USE_SCRIPTED_AI.parse('true')).toBe(true);
    expect(apiSchema.shape.USE_SCRIPTED_AI.parse('false')).toBe(false);
    expect(apiSchema.shape.USE_SCRIPTED_AI.parse(undefined)).toBe(false);
  });
});

describe('apiSchema in-process worker toggle', () => {
  it('reads RUN_WORKERS as a boolean string, defaulting to false', () => {
    expect(apiSchema.shape.RUN_WORKERS.parse('true')).toBe(true);
    expect(apiSchema.shape.RUN_WORKERS.parse('false')).toBe(false);
    expect(apiSchema.shape.RUN_WORKERS.parse(undefined)).toBe(false);
  });
});

describe('apiSchema PostHog flag settings', () => {
  it('uses the US host when the host is unset or empty, and takes a given one', () => {
    expect(apiSchema.shape.POSTHOG_HOST.parse(undefined)).toBe('https://us.i.posthog.com');
    expect(apiSchema.shape.POSTHOG_HOST.parse('')).toBe('https://us.i.posthog.com');
    expect(apiSchema.shape.POSTHOG_HOST.parse('https://eu.i.posthog.com')).toBe(
      'https://eu.i.posthog.com',
    );
  });

  it('leaves the key unset when it is not given', () => {
    expect(apiSchema.shape.POSTHOG_PROJECT_TOKEN.parse(undefined)).toBeUndefined();
  });
});

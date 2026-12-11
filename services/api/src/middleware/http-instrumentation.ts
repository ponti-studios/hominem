import { httpInstrumentationMiddleware } from '@hono/otel';
import { every } from 'hono/combine';
import { createMiddleware } from 'hono/factory';

/**
 * Traces and times every request with Hono's OpenTelemetry middleware. The two additions keep
 * it inside our telemetry privacy contract (see `packages/telemetry/src/node.ts`).
 */
export function httpInstrumentation() {
  return every(
    httpInstrumentationMiddleware({
      serviceName: 'api',
      serviceVersion: process.env.npm_package_version || '0.0.0',
      // Paths and query strings hold ids and tokens; `http.route` already names the endpoint.
      getUrlFull: (c) => new URL(c.req.url).origin,
    }),
    // The middleware would copy a thrown error's message onto the span. Hide it: our error
    // handlers have already recorded a scrubbed exception.
    createMiddleware(async (c, next) => {
      await next();
      c.error = undefined;
    }),
  );
}

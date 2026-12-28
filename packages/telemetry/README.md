# @hominem/telemetry

Shared logging primitives for Hominem services and apps.

```typescript
import { logger, LOG_MESSAGES } from '@hominem/telemetry';

logger.warn(LOG_MESSAGES.LOCAL_STORE_VALIDATION_FAILED, {
  error,
});
```

## Exports

- `@hominem/telemetry` - client-safe `logger`, `LOG_MESSAGES`, `LogMessage`, and tracing helpers. Apps such as Omiro import this root on React Native.
- `@hominem/telemetry/node` - Node-only OTLP/New Relic traces, metrics, and logs. Server-only: apps must not import it (enforced by `scripts/check-workspace-boundaries.mjs`).

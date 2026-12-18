# thames-core (shared Swift pieces)

Extracted Swift modules from Thames that Omiro/migration still use. This is **not** the legacy
engine monolith: the direct OpenRouter provider, conversation engine, credentials, budget/spend
ledger, local memory store, speech packs, audio stack, generated voice samples and test fixtures
were removed from this package on 2026-12-17.

Products:

- `VoiceTelemetry` — content-free telemetry events, sink protocol, log/fan-out helpers.
- `WatchPresentation` — checking/starting orb rules.
- `WatchLinkModel` — Watch/phone wire values, ports and timing.
- `WatchDecision` — pure Watch state machine and effects.
- `WatchRuntime` — `WatchModel` orchestration over the Watch ports.

The package has no external dependencies and platforms iOS 18 / macOS 15 / watchOS 10.

Icons, palettes and glyphs are no longer generated into this package. Omiro uses Lucide icons
through `AppIcon`; Watch surfaces choose SVG assets or SF Symbols when ported, and real-time visuals
such as the orb stay in drawing code.

```bash
swift test
```

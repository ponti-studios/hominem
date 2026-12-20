# OmiroWatchCore

The Swift logic behind Omiro's Watch app, as a local package with no external dependencies. Platforms
are iOS 18, macOS 15 and watchOS 10. Prebuild attaches it to the `OmiroWatch` target
(`apps/omiro/plugins/withWatchApp.js`). The Watch's views and adapters (recording, link, files,
haptics) are next door in `../OmiroWatch/`.

Products:

- `WatchLinkModel`: Watch/phone wire values, link status, ports and timing. The base of the rest.
- `WatchDecision`: the pure Watch state machine and its effects.
- `WatchRuntime`: `WatchModel`, which runs the state machine over the ports and handles requests.
- `VoiceTelemetry`: content-free telemetry events, sink protocol, log and fan-out helpers.
- `WatchPresentation`: checking and starting orb rules.

There's no conversation engine, provider, credentials or billing here. Watch turns go through the
phone into Omiro's normal chat path. Icons and palettes are app-owned (SF Symbols or SVG on the
Watch), and live visuals stay in drawing code.

```bash
swift test
```

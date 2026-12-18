# Hominem Swift Packages

These are the shared Swift packages inside the Hominem monorepo (`packages/hominem-swift/`).
Consumers attach this directory as a local Swift package; do not publish it as a separate package.

## Packages

Add reusable Swift packages under `packages/hominem-swift/packages/<package-name>/` and wire their
targets in the root `Package.swift`.

Each package must contain its own `Package.swift`, README, sources, and tests.
Keep platform and app entitlement code in the consuming app.

## Checks

Run package checks from the package directory:

```sh
swift test
swift build
```

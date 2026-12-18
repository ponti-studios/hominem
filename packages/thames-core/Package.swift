// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "ThamesCore",
  // iOS 18, macOS 15 and watchOS 10: the shared Watch runtime/contracts and telemetry.
  platforms: [.iOS(.v18), .macOS(.v15), .watchOS(.v10)],
  products: [
    .library(name: "VoiceTelemetry", targets: ["VoiceTelemetry"]),
    .library(name: "WatchPresentation", targets: ["WatchPresentation"]),
    .library(name: "WatchLinkModel", targets: ["WatchLinkModel"]),
    .library(name: "WatchDecision", targets: ["WatchDecision"]),
    .library(name: "WatchRuntime", targets: ["WatchRuntime"]),
  ],
  targets: [
    .target(name: "WatchPresentation"),
    .target(name: "WatchLinkModel"),
    .target(name: "WatchDecision", dependencies: ["WatchLinkModel"]),
    .target(name: "VoiceTelemetry", dependencies: ["WatchLinkModel"]),
    .target(
      name: "WatchRuntime", dependencies: ["WatchLinkModel", "WatchDecision", "VoiceTelemetry"]),
    .testTarget(
      name: "VoiceTelemetryTests",
      dependencies: ["VoiceTelemetry", "WatchDecision", "WatchLinkModel"]),
    .testTarget(name: "WatchPresentationTests", dependencies: ["WatchPresentation"]),
    .testTarget(name: "WatchLinkModelTests", dependencies: ["WatchLinkModel"]),
    .testTarget(name: "WatchDecisionTests", dependencies: ["WatchDecision", "WatchLinkModel"]),
    .testTarget(
      name: "WatchRuntimeTests",
      dependencies: [
        "WatchRuntime", "WatchPresentation", "WatchLinkModel", "WatchDecision", "VoiceTelemetry",
      ]),
  ],
  swiftLanguageModes: [.v5]
)

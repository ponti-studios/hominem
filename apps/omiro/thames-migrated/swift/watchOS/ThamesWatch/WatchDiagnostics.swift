import Foundation
import Sentry
import ThamesCore
import WatchConnectivity

// Swift: the Watch's side of diagnostics. The Watch cannot read `.env`, so the phone passes it the
// Sentry address and whether reporting is on, inside the same WatchConnectivity context that
// carries the status. The settings are saved here so the next launch can start reporting at once.
// As on the phone, nothing in an event can carry what a person said (see ThamesCore Telemetry.swift).
/// Crash reporting and link-health breadcrumbs on the Watch.
enum WatchDiagnostics {
  private static let key = "diagnostics.config"

  /// The last content-free lines, kept in memory.
  static let log = TelemetryLog()
  static let telemetry: Telemetry = TelemetryFanOut([
    log, WatchSentryTelemetry(), WatchLogSender(log),
  ])

  /// Starts reporting from the settings saved at the last launch, if there are any and it is on.
  static func startSaved() {
    guard let saved = UserDefaults.standard.dictionary(forKey: key) else { return }
    apply(saved, persist: false)
  }

  /// Takes the phone's settings: start reporting, or stop it when it is switched off.
  static func apply(_ config: [String: Any], persist: Bool = true) {
    if persist { UserDefaults.standard.set(config, forKey: key) }
    let enabled = config["enabled"] as? Bool ?? false
    guard enabled, let dsn = config["dsn"] as? String, !dsn.isEmpty else {
      if SentrySDK.isEnabled { SentrySDK.close() }
      return
    }
    guard !SentrySDK.isEnabled else { return }
    SentrySDK.start { options in
      options.dsn = dsn
      if let environment = config["environment"] as? String { options.environment = environment }
      options.releaseName = config["release"] as? String
      options.sendDefaultPii = false
      options.enableNetworkBreadcrumbs = false
      options.enableAutoBreadcrumbTracking = false
      options.tracesSampleRate = 0
    }
  }
}

/// Turns link-health events into Sentry breadcrumbs, so a Watch crash arrives with what the radio
/// was doing just before it.
final class WatchSentryTelemetry: Telemetry, @unchecked Sendable {
  func record(_ event: TelemetryEvent) {
    guard SentrySDK.isEnabled else { return }
    let crumb = Breadcrumb(level: .info, category: "thames")
    crumb.message = event.line
    SentrySDK.addBreadcrumb(crumb)
    // A breadcrumb is only uploaded with a later event, so the two timings people ask about are also
    // sent on their own: a small transaction each, with the figure as a measurement.
    switch event {
    case .clipDelivered(let ms, let reachable):
      send(
        "watch.clip_delivery", ms: ms, measurement: "delivery",
        tag: ("reachable", reachable ? "yes" : "no"))
    case .watchLaunchChecked(let outcome, let ms):
      send("watch.launch_check", ms: ms, measurement: "check", tag: ("outcome", outcome.rawValue))
    default:
      break
    }
  }

  /// The React Native SDK leaves tracing off, so the transaction is marked sampled here, as the
  /// phone does for a turn. It ends now and started `ms` ago.
  private func send(
    _ name: String, ms: Double, measurement: String, tag: (key: String, value: String)
  ) {
    let end = Date()
    let transaction = SentrySDK.startTransaction(
      transactionContext: TransactionContext(
        name: name, operation: "thames.watch", sampled: .yes, sampleRate: 1, sampleRand: 0))
    transaction.startTimestamp = end.addingTimeInterval(-ms / 1000)
    transaction.setTag(value: tag.value, key: tag.key)
    transaction.setMeasurement(
      name: measurement, value: ms as NSNumber, unit: MeasurementUnitDuration.millisecond)
    transaction.timestamp = end
    transaction.finish()
  }
}

/// Sends the Watch's last lines to the iPhone, so a problem report holds both. The lines go as the
/// Watch's application context (the latest one wins), at most once every 20 seconds, and only while
/// reporting is on. Like every line, they carry no content.
final class WatchLogSender: Telemetry, @unchecked Sendable {
  private let log: TelemetryLog
  private let lock = NSLock()
  private var pending = false

  init(_ log: TelemetryLog) { self.log = log }

  func record(_ event: TelemetryEvent) {
    guard SentrySDK.isEnabled else { return }
    let schedule = lock.withLock { () -> Bool in
      defer { pending = true }
      return !pending
    }
    guard schedule else { return }
    DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 20) { [self] in
      lock.withLock { pending = false }
      let session = WCSession.default
      guard session.activationState == .activated else { return }
      try? session.updateApplicationContext(["watchLog": log.text])
    }
  }
}

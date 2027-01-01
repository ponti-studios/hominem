import Foundation
import NewRelic
import React
import ThamesCore
import UIKit
import os

// Swift: this file is the app's side of diagnostics. ThamesCore describes what happened as
// content-free `TelemetryEvent`s (see ThamesCore/Telemetry/Telemetry.swift); this turns them into
// New Relic breadcrumbs and custom events, keeps the last lines for a problem report, and decides
// whether anything may be sent at all. Nothing here can see what a person said: events carry no text.

/// Where this build came from. TestFlight installs carry a receipt named "sandboxReceipt" and App
/// Store installs one named "receipt"; a simulator or Debug build counts as "debug".
enum BuildChannel: String {
  case appstore, testflight, debug

  static var current: BuildChannel {
    #if DEBUG || targetEnvironment(simulator)
      // The simulator has a receipt named like an App Store one, but it is not an App Store build.
      return .debug
    #else
      return Bundle.main.appStoreReceiptURL?.lastPathComponent == "receipt"
        ? .appstore : .testflight
    #endif
  }
}

/// Whether diagnostics may be sent, and where they are kept. On for TestFlight builds, off for the
/// App Store until the person switches it on, and off for Debug builds. A saved choice wins.
enum Diagnostics {
  private static let key = "diagnostics.on"

  static var enabled: Bool {
    if let saved = UserDefaults.standard.object(forKey: key) as? Bool { return saved }
    return BuildChannel.current == .testflight
  }

  /// Lets the lines `NewRelicTelemetry` logs reach New Relic Logs. Must run before the agent starts.
  static func allowLogForwarding() {
    guard enabled else { return }
    NewRelic.enableFeatures(.NRFeatureFlag_LogReporting)
  }

  static func setEnabled(_ on: Bool) {
    UserDefaults.standard.set(on, forKey: key)
  }

  /// The Sentry address for the Watch, given by JavaScript at launch (it comes from `.env`). The phone
  /// reports to New Relic; New Relic cannot report Watch crashes, so the Watch keeps Sentry.
  static var dsn = ""

  /// What the Watch needs to report on its own: the address and whether reporting is on. Sent in
  /// the WatchConnectivity context beside the status. Nil until the address is known.
  static var watchConfig: [String: Any]? {
    guard !dsn.isEmpty else { return nil }
    let info = Bundle.main.infoDictionary ?? [:]
    let release =
      "\(Bundle.main.bundleIdentifier ?? "io.ponti.thames").watchkitapp@\(info["CFBundleShortVersionString"] as? String ?? "0")+\(info["CFBundleVersion"] as? String ?? "0")"
    return [
      "dsn": dsn, "enabled": enabled, "environment": BuildChannel.current.rawValue,
      "release": release,
    ]
  }

  /// The last content-free lines, kept in memory for a crash or problem report.
  static let log = TelemetryLog()

  /// The Watch's last lines, as it last sent them (empty until it has).
  static var watchLog: String {
    get { watchLock.withLock { watchLines } }
    set { watchLock.withLock { watchLines = newValue } }
  }
  private static let watchLock = NSLock()
  nonisolated(unsafe) private static var watchLines = ""

  /// What a problem report holds: this iPhone's lines, then the Watch's.
  static var reportText: String {
    let phone = log.text
    let watch = watchLog
    if watch.isEmpty { return phone }
    return "\(phone.isEmpty ? "(nothing from the iPhone)" : phone)\n\n-- Apple Watch --\n\(watch)"
  }

  /// What the model and the Watch link report into: the on-device log, and New Relic when it may send.
  static let telemetry: Telemetry = TelemetryFanOut([log, NewRelicTelemetry()])

  /// Whether the New Relic agent has been started (JavaScript starts it when diagnostics are on).
  nonisolated(unsafe) static var agentRunning = false
}

/// Turns telemetry events into New Relic breadcrumbs and custom events, when diagnostics are on and
/// the agent has been started (the React Native side starts it with the token from `.env`).
/// Attributes are enum names and numbers only; `TelemetryEvent` has no string a transcript could go in.
final class NewRelicTelemetry: Telemetry, @unchecked Sendable {
  private let lock = NSLock()
  /// The steps of each turn so far, in order, kept until the turn finishes or fails.
  private var steps: [String: [(phase: ProcessingPhase, ms: Double)]] = [:]
  /// The marks of each turn so far, kept the same way, so one `ThamesTurn` carries the whole timeline.
  private var marks: [String: [(mark: TurnMark, ms: Double)]] = [:]

  func record(_ event: TelemetryEvent) {
    guard Diagnostics.enabled, Diagnostics.agentRunning else { return }
    NewRelic.recordBreadcrumb("thames", attributes: ["line": event.line])
    // The same content-free line, so it shows in New Relic Logs. Failures log as errors.
    if case .turnFailed = event {
      NewRelic.logError(event.line)
    } else {
      NewRelic.logInfo(event.line)
    }

    switch event {
    case .step(let phase, let ms, let turn):
      // One event per step, so "how many transcriptions / replies" is a plain count by phase.
      NewRelic.recordCustomEvent(
        "ThamesStep", attributes: ["phase": phase.rawValue, "ms": ms])
      guard let turn else { return }
      lock.withLock { steps[turn, default: []].append((phase, ms)) }
    case .turnFinished(let timings, let turn):
      sendTurn(timings, turn: turn)
    case .turnFailed(let failure, let phase, let turn):
      forget(turn)
      NewRelic.recordCustomEvent(
        "ThamesTurnFailed", attributes: ["failure": failure.rawValue, "phase": phase.rawValue])
    case .turnWaiting(let turn):
      forget(turn)
    case .webSearch(let requests, let ms, let costUsd, let status):
      NewRelic.recordCustomEvent(
        "ThamesWebSearch",
        attributes: [
          "status": status.rawValue, "requests": requests, "ms": ms, "costUsd": costUsd,
        ])
    case .headsetPress(let command, let outcome):
      NewRelic.recordCustomEvent(
        "ThamesHeadsetPress",
        attributes: ["command": command.rawValue, "outcome": outcome.rawValue])
    case .startRequest(let source, let stage, let app):
      // Every way in from outside the app, so a start that never reaches the microphone shows
      // where it stopped.
      NewRelic.recordCustomEvent(
        "ThamesStartRequest",
        attributes: [
          "source": source.rawValue, "stage": stage.rawValue, "appState": app.rawValue,
        ])
    case .micFailed(let code, let attempts, let app):
      // The app state and the system's error number are what tell the causes apart.
      NewRelic.recordCustomEvent(
        "ThamesMicFailed",
        attributes: ["appState": app.rawValue, "errorCode": code, "attempts": attempts])
    case .micOpened(let ms, let route):
      NewRelic.recordCustomEvent(
        "ThamesMicOpen", attributes: ["route": route.rawValue, "ms": ms])
    case .tapIgnored(let action, let reason):
      NewRelic.recordCustomEvent(
        "ThamesTapIgnored", attributes: ["action": action.rawValue, "reason": reason.rawValue])
    case .call(let call, let ms, let status, let failure, let attempt):
      // One event per request attempt, so a failed one-call attempt is a row before the fallback's.
      NewRelic.recordCustomEvent(
        "ThamesCall",
        attributes: [
          "call": call.rawValue, "ms": ms, "status": status, "attempt": attempt,
          "ok": failure == nil, "failure": failure?.rawValue ?? "none",
        ])
    case .mark(let mark, let ms, let turn):
      NewRelic.recordCustomEvent(
        "ThamesMark", attributes: ["mark": mark.rawValue, "ms": ms, "turn": turn ?? "none"])
      guard let turn else { return }
      lock.withLock { marks[turn, default: []].append((mark, ms)) }
    case .link, .memorySynced, .watchLaunchChecked, .clipDelivered, .storeReset, .keepNote:
      // One generic event, so these are queryable as events and not only as log lines.
      NewRelic.recordCustomEvent("ThamesEvent", attributes: ["line": event.line])
    }
  }

  private func forget(_ turn: String?) {
    guard let turn else { return }
    lock.withLock {
      _ = steps.removeValue(forKey: turn)
      _ = marks.removeValue(forKey: turn)
    }
  }

  /// A finished turn as one event: the totals, and the time of each step.
  private func sendTurn(_ timings: TurnTimings, turn: String?) {
    let measured = turn.flatMap { id in lock.withLock { steps.removeValue(forKey: id) } } ?? []
    var attributes: [String: Any] = [
      "source": timings.source.rawValue,
      "recorded": timings.recordedMs,
      "transcribe": timings.transcribeMs,
      "reply": timings.replyMs,
      "spokenCharacters": timings.spokenCharacters,
    ]
    if let first = timings.firstSoundMs { attributes["firstSound"] = first }
    let reached = turn.flatMap { id in lock.withLock { marks.removeValue(forKey: id) } } ?? []
    for (mark, ms) in reached { attributes["at_\(mark.rawValue)"] = ms }
    for step in measured { attributes["\(step.phase.rawValue)Ms", default: 0] = step.ms }
    NewRelic.recordCustomEvent("ThamesTurn", attributes: attributes)
  }
}

// Swift: a React Native module is an NSObject the JS side can call. `constantsToExport` hands JS a
// few values once, when the module loads.
/// What the screens and the New Relic setup in JavaScript need to know: where the build came from,
/// whether diagnostics may be sent, and a way to switch them.
@objc(DiagnosticsBridge)
final class DiagnosticsBridge: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func constantsToExport() -> [AnyHashable: Any]! {
    let info = Bundle.main.infoDictionary ?? [:]
    return [
      "channel": BuildChannel.current.rawValue,
      "enabled": Diagnostics.enabled,
      "release":
        "\(Bundle.main.bundleIdentifier ?? "io.ponti.thames")@\(info["CFBundleShortVersionString"] as? String ?? "0")+\(info["CFBundleVersion"] as? String ?? "0")",
    ]
  }

  @objc func setEnabled(_ on: Bool) {
    Diagnostics.setEnabled(on)
    if !on {
      NewRelic.shutdown()
      Diagnostics.agentRunning = false
    }
    WatchConnectivityBridge.shared.refreshContext()
  }

  /// The content-free lines the report would hold, as text. Shown in full before anything is sent.
  @objc func reportText(
    _ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    resolve(Diagnostics.reportText)
  }

  /// Puts the report on the clipboard, so it can be pasted into a message.
  @objc func copyText(_ text: String) {
    DispatchQueue.main.async { UIPasteboard.general.string = text }
  }

  /// JavaScript calls this once it has started the New Relic agent, so native events may be sent.
  @objc func agentStarted() {
    Diagnostics.agentRunning = true
  }

  /// Gives the phone the Sentry address, so it can pass it to the Watch (which keeps Sentry).
  @objc func configure(_ dsn: String) {
    Diagnostics.dsn = dsn
    #if DEBUG
      // A probe for the trace path: a made-up turn, sent without needing a spoken one.
      if ProcessInfo.processInfo.environment["THAMES_TRACE_PROBE"] != nil {
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
          let probe = Diagnostics.telemetry
          probe.record(.step(.transcribing, ms: 900, turn: "probe"))
          probe.record(.step(.responding, ms: 1400, turn: "probe"))
          probe.record(
            .turnFinished(
              TurnTimings(
                recordedMs: 3000, firstSoundMs: 2500, transcribeMs: 900, replyMs: 1400,
                spokenCharacters: 120, source: .phone), turn: "probe"))
        }
      }
    #endif
    WatchConnectivityBridge.shared.refreshContext()
  }
}

import Foundation
import WatchLinkModel

// PRIVACY: keep telemetry content-free; use closed enums, numbers and opaque ids, never a String payload.
public enum TelemetryFailure: String, Sendable {
  case spendCap, noSpeech, emptyAnswer, missingData, saveFailed, playback
  case network, unauthorized, rateLimited, serverError, clientError
  case microphone, other
  case unheard
}

public enum ProviderCall: String, Sendable {
  case hear
  case transcribe
  case reply
  case speech
}

public enum TurnMark: String, Sendable {
  case tapTalk, tapSend
  case recordingStopped
  case recordingSaved
  case turnStarted
  case wordsRequested, wordsReady
  case replyRequested, replyFirstText, replyFinished
  case speechFirstChunk, playbackStarted
  case playbackFinished
}

public enum WebSearchStatus: String, Sendable {
  case searched, failed
}

public struct TurnTimings: Equatable, Sendable {
  public var recordedMs: Double
  public var firstSoundMs: Double?
  public var transcribeMs: Double
  public var replyMs: Double
  public var spokenCharacters: Double
  public var source: TelemetrySource

  public init(
    recordedMs: Double, firstSoundMs: Double?, transcribeMs: Double, replyMs: Double,
    spokenCharacters: Double, source: TelemetrySource
  ) {
    self.recordedMs = recordedMs
    self.firstSoundMs = firstSoundMs
    self.transcribeMs = transcribeMs
    self.replyMs = replyMs
    self.spokenCharacters = spokenCharacters
    self.source = source
  }
}

public enum LaunchCheckOutcome: String, Sendable {
  case answered
  case freshSnapshot
  case gaveUp
}

public enum HeadsetCommand: String, Sendable {
  case press, doublePress
}

public enum HeadsetOutcome: String, Sendable {
  case startedListening, sent, paused, resumed, interruptedAndListening
  case ignored
}

public enum AppForeground: String, Sendable {
  case active, inactive, background
}

public enum StartSource: String, Sendable {
  case intent
  case control
  case watchIntent
}

public enum StartStage: String, Sendable {
  case requested
}

public enum TelemetryRoute: String, Sendable {
  case speaker, headphones, other
}

public enum IgnoredAction: String, Sendable {
  case talk, send, cancelRecording, stopPlayback, pause, resumeSavedTurn, sendWaitingTurn
}

public enum IgnoredReason: String, Sendable {
  case notLoaded
  case micOpening
  case busy
  case wrongState
  case inactive
  case nothingToResume
}

public enum TelemetryEvent: Equatable, Sendable {
  case step(ProcessingPhase, ms: Double, turn: String?)
  case turnFinished(TurnTimings, turn: String?)
  case turnFailed(TelemetryFailure, during: ProcessingPhase, turn: String?)
  case turnWaiting(turn: String?)
  case webSearch(requests: Int, ms: Double, costUsd: Double, status: WebSearchStatus)
  case link(LinkEvent, source: TelemetrySource, phase: ProcessingPhase?)
  case memorySynced(facts: Double, ms: Double)
  case watchLaunchChecked(LaunchCheckOutcome, ms: Double)
  case clipDelivered(ms: Double, reachableAtSend: Bool)
  case storeReset
  case keepNote(KeepOutcome)
  case headsetPress(HeadsetCommand, HeadsetOutcome)
  case micOpened(ms: Double, route: TelemetryRoute)
  case micFailed(code: Int, attempts: Int, app: AppForeground)
  case tapIgnored(IgnoredAction, IgnoredReason)
  case startRequest(StartSource, StartStage, app: AppForeground)
  case call(ProviderCall, ms: Double, status: Int, failure: TelemetryFailure?, attempt: Int)
  case mark(TurnMark, ms: Double, turn: String?)

  public var line: String {
    switch self {
    case .step(let phase, let ms, let turn):
      return "step \(phase.rawValue) \(Int(ms))ms\(Self.tag(turn))"
    case .turnFinished(let timings, let turn):
      let first = timings.firstSoundMs.map { " firstSound=\(Int($0))ms" } ?? ""
      return
        "turn finished \(timings.source.rawValue) recorded=\(Int(timings.recordedMs))ms transcribe=\(Int(timings.transcribeMs))ms reply=\(Int(timings.replyMs))ms\(first) spoken=\(Int(timings.spokenCharacters))\(Self.tag(turn))"
    case .turnFailed(let failure, let phase, let turn):
      return "turn failed \(failure.rawValue) during=\(phase.rawValue)\(Self.tag(turn))"
    case .turnWaiting(let turn):
      return "turn waiting for service\(Self.tag(turn))"
    case .webSearch(let requests, let ms, let cost, let status):
      return
        "web search requests=\(requests) \(Int(ms))ms cost=\(String(format: "%.4f", cost)) status=\(status.rawValue)"
    case .link(let event, let source, let phase):
      return
        "link \(event.rawValue) \(source.rawValue)\(phase.map { " phase=\($0.rawValue)" } ?? "")"
    case .memorySynced(let facts, let ms):
      return "memory synced facts=\(Int(facts)) \(Int(ms))ms"
    case .watchLaunchChecked(let outcome, let ms):
      return "watch launch check \(outcome.rawValue) \(Int(ms))ms"
    case .clipDelivered(let ms, let reachable):
      return "clip delivered \(Int(ms))ms reachable=\(reachable)"
    case .storeReset:
      return "memory store reset"
    case .keepNote(let outcome):
      return "keep note \(outcome.rawValue)"
    case .headsetPress(let command, let outcome):
      return "headset \(command.rawValue) \(outcome.rawValue)"
    case .micOpened(let ms, let route):
      return "mic opened \(Int(ms))ms route=\(route.rawValue)"
    case .startRequest(let source, let stage, let app):
      return "start \(source.rawValue) \(stage.rawValue) app=\(app.rawValue)"
    case .tapIgnored(let action, let reason):
      return "tap ignored \(action.rawValue) because=\(reason.rawValue)"
    case .micFailed(let code, let attempts, let app):
      return "mic failed code=\(code) attempts=\(attempts) app=\(app.rawValue)"
    case .call(let call, let ms, let status, let failure, let attempt):
      return
        "call \(call.rawValue) \(Int(ms))ms status=\(status) attempt=\(attempt)\(failure.map { " failure=\($0.rawValue)" } ?? "")"
    case .mark(let mark, let ms, let turn):
      return "mark \(mark.rawValue) \(Int(ms))ms\(Self.tag(turn))"
    }
  }

  private static func tag(_ turn: String?) -> String { turn.map { " turn=\($0)" } ?? "" }
}

public protocol Telemetry: Sendable {
  func record(_ event: TelemetryEvent)
}

public struct NoTelemetry: Telemetry {
  public init() {}
  public func record(_ event: TelemetryEvent) {}
}

public struct TelemetryFanOut: Telemetry {
  private let sinks: [any Telemetry]
  public init(_ sinks: [any Telemetry]) { self.sinks = sinks }
  public func record(_ event: TelemetryEvent) { for sink in sinks { sink.record(event) } }
}

public final class RecordingTelemetry: Telemetry, @unchecked Sendable {
  private let lock = NSLock()
  private var stored: [TelemetryEvent] = []
  public init() {}
  public func record(_ event: TelemetryEvent) { lock.withLock { stored.append(event) } }
  public var events: [TelemetryEvent] { lock.withLock { stored } }
}

public final class TelemetryLog: Telemetry, @unchecked Sendable {
  public struct Entry: Equatable, Sendable {
    public let at: Date
    public let text: String
  }

  private let lock = NSLock()
  private var stored: [Entry] = []
  private let limit: Int
  private let now: @Sendable () -> Date

  public init(limit: Int = 200, now: @escaping @Sendable () -> Date = { Date() }) {
    self.limit = max(1, limit)
    self.now = now
  }

  public func record(_ event: TelemetryEvent) {
    let entry = Entry(at: now(), text: event.line)
    lock.withLock {
      stored.append(entry)
      if stored.count > limit { stored.removeFirst(stored.count - limit) }
    }
  }

  public var entries: [Entry] { lock.withLock { stored } }

  public var text: String {
    let formatter = ISO8601DateFormatter()
    return entries.map { "\(formatter.string(from: $0.at))  \($0.text)" }.joined(separator: "\n")
  }
}

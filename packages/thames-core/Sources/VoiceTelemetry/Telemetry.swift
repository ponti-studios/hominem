import WatchLinkModel
import Foundation

// Swift: this file is a "port": a protocol that says what the app needs from the outside world
// (here, somewhere to send diagnostics) without saying how. The real sender (Sentry) lives in the
// app targets, so this package never imports it, and tests pass a fake. The same idea as the other
// protocols in Ports.swift and WatchPorts.swift.
//
// PRIVACY: nothing in this file can carry what a person said, what Thames said, or what it
// remembers. An event is built from closed enums, numbers and an opaque id, and nothing else. A
// message from a server or an error's own text cannot be put in one, so it cannot be sent by
// mistake. Keep it that way: do not add a `String` payload to any case.

/// Why a turn did not finish. A closed list, so no text from a server can ride along.
public enum TelemetryFailure: String, Sendable {
  case spendCap, noSpeech, emptyAnswer, missingData, saveFailed, playback
  case network, unauthorized, rateLimited, serverError, clientError
  case microphone, other
  /// The model answered but did not open with the words it heard (the one-call route).
  case unheard
}

/// A request to a model or voice service. A closed list, so a call can be told from the next without text.
public enum ProviderCall: String, Sendable {
  /// The one-call route: the recording goes to an audio model that writes the words and answers.
  case hear
  /// The recording goes to a transcription model.
  case transcribe
  /// The reply is written.
  case reply
  /// One piece of speech is made.
  case speech
}

/// Points along a turn, from the tap on the orb to the first sound. Each is recorded with the time
/// since the turn's own start (the end of the recording), so one turn reads as a timeline.
public enum TurnMark: String, Sendable {
  /// The orb was tapped to start listening, and to send.
  case tapTalk, tapSend
  /// The recording stopped and its file is closed.
  case recordingStopped
  /// The recording was copied to the saved-turn folder.
  case recordingSaved
  /// The turn's work began.
  case turnStarted
  /// The words were asked for, and came back.
  case wordsRequested, wordsReady
  /// The reply was asked for; its first words and its last arrived.
  case replyRequested, replyFirstText, replyFinished
  /// The first piece of speech was ready, and was handed to the speaker.
  case speechFirstChunk, playbackStarted
  /// Everything has been heard.
  case playbackFinished
}

/// How a turn with web search turned on ended. Turns where the model did not search are not recorded.
public enum WebSearchStatus: String, Sendable {
  case searched, failed
}

/// How long the parts of one finished turn took, in milliseconds, with sizes but no words.
public struct TurnTimings: Equatable, Sendable {
  /// The recording itself.
  public var recordedMs: Double
  /// From the end of the recording to the first sound of the reply, when it was measured.
  public var firstSoundMs: Double?
  public var transcribeMs: Double
  public var replyMs: Double
  /// How many characters were spoken (a size, not the text).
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

/// How a Watch launch ended its "checking iPhone" step.
public enum LaunchCheckOutcome: String, Sendable {
  /// The phone answered the Watch's question.
  case answered
  /// A snapshot the phone had just sent arrived first.
  case freshSnapshot
  /// Nothing came in time; the Watch showed its last state labelled "Last seen".
  case gaveUp
}

/// A press on a headphone stem or the lock screen: once ("toggle", play/pause) or twice ("talk",
/// next track).
public enum HeadsetCommand: String, Sendable {
  case press, doublePress
}

/// What a headphone press did, decided by what Thames was doing when it arrived.
public enum HeadsetOutcome: String, Sendable {
  case startedListening, sent, paused, resumed, interruptedAndListening
  /// The press arrived while Thames was not ready for it (the microphone was still opening, or the
  /// conversation had not loaded), so nothing happened.
  case ignored
}

/// Whether the app was the one on screen when something happened. iOS can refuse to open the
/// microphone for an app that is not active (Control Center open, the phone locked).
public enum AppForeground: String, Sendable {
  case active, inactive, background
}

/// Where a request to start listening came from, outside the app's own buttons.
public enum StartSource: String, Sendable {
  /// Siri, a Shortcut or the Action button, opening the app.
  case intent
  /// The Control Center control (it opens `thames://talk`).
  case control
  /// The Apple Watch's Action button or Siri.
  case watchIntent
}

/// How far a start request got.
public enum StartStage: String, Sendable {
  case requested
}

/// Where sound is going, in three words, never a device's name.
public enum TelemetryRoute: String, Sendable {
  case speaker, headphones, other
}

/// A control the person pressed that did nothing.
public enum IgnoredAction: String, Sendable {
  case talk, send, cancelRecording, stopPlayback, pause, resumeSavedTurn, sendWaitingTurn
}

/// Why a press did nothing. Closed, so no text rides along.
public enum IgnoredReason: String, Sendable {
  /// Conversations had not finished loading.
  case notLoaded
  /// The microphone was still opening.
  case micOpening
  /// Already listening, working or running a turn.
  case busy
  /// Nothing of that kind was going on (not recording, no reply playing).
  case wrongState
  /// Thames was not the app in front.
  case inactive
  /// Nothing saved was ready to send.
  case nothingToResume
}

/// One thing worth knowing happened. Closed on purpose (see the note at the top of the file).
public enum TelemetryEvent: Equatable, Sendable {
  /// A step of a turn ended after `ms`. `turn` is an opaque id that ties a turn's events together.
  case step(ProcessingPhase, ms: Double, turn: String?)
  case turnFinished(TurnTimings, turn: String?)
  case turnFailed(TelemetryFailure, during: ProcessingPhase, turn: String?)
  /// The turn was kept to send when service returns.
  case turnWaiting(turn: String?)
  /// A turn that searched, or failed with search on: only counts, duration and charge.
  case webSearch(requests: Int, ms: Double, costUsd: Double, status: WebSearchStatus)
  /// The phone and Watch link. `phase` is the step the status concerned, when it concerned one.
  case link(LinkEvent, source: TelemetrySource, phase: ProcessingPhase?)
  /// A background sync of memory finished: how many facts the phone holds now, and how long it took.
  case memorySynced(facts: Double, ms: Double)
  /// The Watch finished checking its saved state against the phone's: how it ended and how long it took.
  case watchLaunchChecked(LaunchCheckOutcome, ms: Double)
  /// A clip recorded on the Watch reached the phone and the phone said so: milliseconds from the Watch
  /// first sending it to the acknowledgement arriving, and whether the phone was reachable when sent.
  case clipDelivered(ms: Double, reachableAtSend: Bool)
  /// The store could not be written and was rebuilt from the server.
  case storeReset
  /// A conversation was kept as a note, and how far that got.
  case keepNote(KeepOutcome)
  /// A headphone press arrived and what it did.
  case headsetPress(HeadsetCommand, HeadsetOutcome)
  /// From asking for the microphone to it being open (a Bluetooth headset can take a second or two).
  case micOpened(ms: Double, route: TelemetryRoute)
  /// The microphone could not be opened after every try: the system's error number, how many tries
  /// were made, and whether the app was on screen.
  case micFailed(code: Int, attempts: Int, app: AppForeground)
  /// A press that did nothing, and why.
  case tapIgnored(IgnoredAction, IgnoredReason)
  /// A request to start listening from outside the app, and how far it got.
  case startRequest(StartSource, StartStage, app: AppForeground)
  /// A request to a model or voice service ended after `ms`. `status` is the HTTP status (0 when none
  /// came back), `failure` is nil when it worked, and `attempt` counts from 1.
  case call(ProviderCall, ms: Double, status: Int, failure: TelemetryFailure?, attempt: Int)
  /// A point along a turn, `ms` after the turn's start (or after the tap, for the taps).
  case mark(TurnMark, ms: Double, turn: String?)

  /// One content-free line for the on-device log and for breadcrumbs.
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

/// Somewhere diagnostics can go. Calls are cheap and never throw, and may come from any thread.
public protocol Telemetry: Sendable {
  func record(_ event: TelemetryEvent)
}

/// Does nothing: the default in tests, previews and builds that send nothing.
public struct NoTelemetry: Telemetry {
  public init() {}
  public func record(_ event: TelemetryEvent) {}
}

/// Passes each event to several places, such as the on-device log and the service.
public struct TelemetryFanOut: Telemetry {
  private let sinks: [any Telemetry]
  public init(_ sinks: [any Telemetry]) { self.sinks = sinks }
  public func record(_ event: TelemetryEvent) { for sink in sinks { sink.record(event) } }
}

// Swift: `NSLock` is a mutex. `withLock { ... }` runs the block holding it, so two threads never
// change `events` at once. `@unchecked Sendable` tells the compiler "I made this safe myself".
/// Keeps every event, for tests.
public final class RecordingTelemetry: Telemetry, @unchecked Sendable {
  private let lock = NSLock()
  private var stored: [TelemetryEvent] = []
  public init() {}
  public func record(_ event: TelemetryEvent) { lock.withLock { stored.append(event) } }
  public var events: [TelemetryEvent] { lock.withLock { stored } }
}

/// The last few events as lines of text, newest last, kept in memory. It is what "Report a problem"
/// and a crash report attach. Every line comes from `TelemetryEvent.line`, so it holds no content.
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

  /// The whole log as text, one dated line each, for attaching to a report.
  public var text: String {
    let formatter = ISO8601DateFormatter()
    return entries.map { "\(formatter.string(from: $0.at))  \($0.text)" }.joined(separator: "\n")
  }
}

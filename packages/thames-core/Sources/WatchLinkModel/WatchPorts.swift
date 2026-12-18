import Foundation

/// A haptic the Watch should play. The Watch maps these to `WKHapticType`.
public enum WatchHaptic: Equatable, Sendable {
  case click, start, stop, success, failure
}

// Swift: PORTS FOR THE WATCH. Same idea as Conversation/Ports.swift but for the Watch app: the
// Watch's decisions live in `WatchModel` and these protocols are the doors it uses to reach the
// real microphone, radio and disk. The real versions are in watchOS/ThamesWatch/WatchAdapters.swift.
/// A clip recorded on the Watch and saved, waiting to reach the phone.
public struct PendingWatchTurn: Codable, Equatable, Sendable {
  public let id: String
  public let path: String
  public let input: String
  public let durationMs: Int
  /// When the clip was first sent (milliseconds since 1970) and whether the phone was reachable then.
  /// Saved with the clip so a relaunch keeps measuring the same wait. Clips saved before these
  /// existed have neither.
  public var sentAt: Double?
  public var reachableAtSend: Bool?

  public init(
    id: String, path: String, input: String, durationMs: Int, sentAt: Double? = nil,
    reachableAtSend: Bool? = nil
  ) {
    self.id = id
    self.path = path
    self.input = input
    self.durationMs = durationMs
    self.sentAt = sentAt
    self.reachableAtSend = reachableAtSend
  }
}

/// A microphone recording in progress. The recorder keeps its own state, keyed by `identifier`.
public struct WatchMicRecording: Equatable, Sendable {
  public let identifier: String
  /// The microphone in use, for the phone to show ("Watch mic (…)").
  public let input: String
  public init(identifier: String, input: String) {
    self.identifier = identifier
    self.input = input
  }
}

/// What the phone link can tell the Watch about itself right now.
public struct WatchLinkInfo: Equatable, Sendable {
  public var isSupported: Bool
  public var isActivated: Bool
  public var isReachable: Bool
  public var isCompanionInstalled: Bool

  public init(
    isSupported: Bool = true, isActivated: Bool = true, isReachable: Bool = true,
    isCompanionInstalled: Bool = true
  ) {
    self.isSupported = isSupported
    self.isActivated = isActivated
    self.isReachable = isReachable
    self.isCompanionInstalled = isCompanionInstalled
  }
}

// Swift: another discriminated union, here of things the phone link can report. Associated
// values have labels (`activated(failed: Bool)`) which read nicely at the use site.
/// Things the phone link reports, in the order they happen.
public enum WatchLinkEvent: Sendable {
  /// Activation finished; `failed` if it ended in an error.
  case activated(failed: Bool)
  case reachabilityChanged
  /// A snapshot of the phone's state, by message or application context.
  case status(WatchStatus)
  /// The phone asks the Watch to send its saved clip again.
  case retryDelivery
  /// A note about a clip: "watch-recording-received" or "watch-recording-rejected".
  case clipNote(command: String, turnId: String)
  /// A file transfer ended. `turnId` names the clip.
  case transferFinished(turnId: String?, failed: Bool)
}

public enum WatchSendResult: Equatable, Sendable {
  case accepted
  case rejected
  case failed
}

/// The conversation with the iPhone: messages, the clip transfer, and what comes back.
public protocol WatchLink: AnyObject, Sendable {
  var info: WatchLinkInfo { get }
  var events: AsyncStream<WatchLinkEvent> { get }
  /// The last snapshot the phone left for the Watch, if any.
  var latestStatus: WatchStatus? { get }
  /// Sends a message and waits for the phone's reply.
  func send(_ message: [String: Any]) async -> WatchSendResult
  /// Asks the phone for its current state.
  func requestStatus() async -> WatchStatus?
  /// Queues a file transfer.
  func transfer(_ url: URL, metadata: [String: Any])
  func hasOutstandingTransfer(turnId: String) -> Bool
  func cancelTransfers(turnId: String)
}

// Swift: `-> (url: URL, durationMs: Int)` returns a labeled tuple.
/// The Watch microphone.
public protocol WatchRecorder: AnyObject, Sendable {
  func requestPermission() async -> Bool
  /// Starts recording; the error's description is shown to the person.
  func start() async throws -> WatchMicRecording
  /// Stops and returns the file and how long it ran.
  func stop(_ recording: WatchMicRecording) async throws -> (url: URL, durationMs: Int)
  /// Stops and throws the recording away.
  func discard(_ recording: WatchMicRecording) async
}

// Swift: `{ get set }` in a protocol means the property is read AND write.
/// Where the Watch keeps a clip until the phone has it, and what it remembers between launches.
public protocol WatchClips: AnyObject, Sendable {
  /// Moves a fresh recording somewhere it survives a relaunch. Async so the move happens off the
  /// main actor: a recording can be megabytes.
  func makeDurable(_ url: URL, id: String) async throws -> URL
  func exists(_ path: String) -> Bool
  func remove(_ path: String)
  func loadPending() -> PendingWatchTurn?
  /// `nil` forgets it.
  func savePending(_ turn: PendingWatchTurn?)
  /// The newest processing error the person has already answered with Try again.
  var dismissedErrorRevision: Double { get set }
}

public protocol WatchHaptics: AnyObject, Sendable {
  func play(_ haptic: WatchHaptic)
}

// Swift: a struct with default values for every property and a second init that sets them all,
// so tests can pass tiny durations. `TimeInterval` is a Double of seconds.
/// How long the Watch shows things. Tests make these short.
public struct WatchTiming: Sendable {
  /// Seconds.
  public var conversationChangeShown: TimeInterval = 1.6
  public var noticeShown: TimeInterval = 3
  public var conversationChangeTimeout: TimeInterval = 6
  /// How long the Watch waits for the phone before showing its last state labelled "Last seen".
  /// `nil` skips the launch check (most tests).
  public var checkGiveUp: TimeInterval? = 5
  /// Waits before asking the phone again while the launch check is open, then the usual poll.
  public var pullRetryDelays: [TimeInterval] = [0.5, 1, 2]
  /// A snapshot the phone stamped less than this long ago counts as current. Seconds.
  public var currentWithin: TimeInterval = 30
  /// Milliseconds since 1970; a test replaces it.
  public var now: @Sendable () -> Double = { Date().timeIntervalSince1970 * 1000 }
  public init() {}
  public init(
    conversationChangeShown: TimeInterval, noticeShown: TimeInterval,
    conversationChangeTimeout: TimeInterval
  ) {
    self.conversationChangeShown = conversationChangeShown
    self.noticeShown = noticeShown
    self.conversationChangeTimeout = conversationChangeTimeout
    checkGiveUp = nil
  }
}

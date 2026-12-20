import Foundation

public enum WatchHaptic: Equatable, Sendable {
  case click, start, stop, success, failure
}

public struct PendingWatchTurn: Codable, Equatable, Sendable {
  public let id: String
  public let path: String
  public let input: String
  public let durationMs: Int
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

public struct WatchMicRecording: Equatable, Sendable {
  public let identifier: String
  public let input: String
  public init(identifier: String, input: String) {
    self.identifier = identifier
    self.input = input
  }
}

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

public enum WatchLinkEvent: Sendable {
  case activated(failed: Bool)
  case reachabilityChanged
  case status(WatchStatus)
  case retryDelivery
  case clipNote(command: String, turnId: String)
  case transferFinished(turnId: String?, failed: Bool)
}

public enum WatchSendResult: Equatable, Sendable {
  case accepted
  case rejected
  case failed
}

public protocol WatchLink: AnyObject, Sendable {
  var info: WatchLinkInfo { get }
  var events: AsyncStream<WatchLinkEvent> { get }
  var latestStatus: WatchStatus? { get }
  func send(_ message: [String: Any]) async -> WatchSendResult
  func requestStatus() async -> WatchStatus?
  func transfer(_ url: URL, metadata: [String: Any])
  func hasOutstandingTransfer(turnId: String) -> Bool
  func cancelTransfers(turnId: String)
}

public protocol WatchRecorder: AnyObject, Sendable {
  func requestPermission() async -> Bool
  func start() async throws -> WatchMicRecording
  func stop(_ recording: WatchMicRecording) async throws -> (url: URL, durationMs: Int)
  func discard(_ recording: WatchMicRecording) async
}

public protocol WatchClips: AnyObject, Sendable {
  func makeDurable(_ url: URL, id: String) async throws -> URL
  func exists(_ path: String) -> Bool
  func remove(_ path: String)
  func loadPending() -> PendingWatchTurn?
  func savePending(_ turn: PendingWatchTurn?)
  var dismissedErrorRevision: Double { get set }
}

public protocol WatchHaptics: AnyObject, Sendable {
  func play(_ haptic: WatchHaptic)
}

public struct WatchTiming: Sendable {
  public var conversationChangeShown: TimeInterval = 1.6
  public var noticeShown: TimeInterval = 3
  public var conversationChangeTimeout: TimeInterval = 6
  public var checkGiveUp: TimeInterval? = 5
  public var pullRetryDelays: [TimeInterval] = [0.5, 1, 2]
  public var currentWithin: TimeInterval = 30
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

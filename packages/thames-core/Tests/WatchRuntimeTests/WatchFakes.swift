import WatchRuntime
import VoiceTelemetry
import WatchLinkModel
import Foundation


final class FakeLink: WatchLink, @unchecked Sendable {
  private let lock = NSLock()
  private var _info = WatchLinkInfo()
  private var _sent: [[String: Any]] = []
  private var _transfers: [(url: URL, metadata: [String: Any])] = []
  private var _outstanding: Set<String> = []
  private var _cancelled: [String] = []
  var replies: [String: WatchSendResult] = [:]
  var statusReply: WatchStatus?
  var latest: WatchStatus?
  private var _statusRequests = 0
  /// Whether `transfer` leaves the clip outstanding (as the real session does).
  var transfersStayOutstanding = true

  let events: AsyncStream<WatchLinkEvent>
  private let continuation: AsyncStream<WatchLinkEvent>.Continuation

  init() {
    var captured: AsyncStream<WatchLinkEvent>.Continuation!
    events = AsyncStream { captured = $0 }
    continuation = captured
  }

  var info: WatchLinkInfo {
    get { lock.withLock { _info } }
    set { lock.withLock { _info = newValue } }
  }
  var statusRequests: Int { lock.withLock { _statusRequests } }
  var latestStatus: WatchStatus? { lock.withLock { latest } }
  var sent: [[String: Any]] { lock.withLock { _sent } }
  var commands: [String] { sent.compactMap { $0["command"] as? String } }
  var transfers: [(url: URL, metadata: [String: Any])] { lock.withLock { _transfers } }
  var cancelled: [String] { lock.withLock { _cancelled } }

  func emit(_ event: WatchLinkEvent) { continuation.yield(event) }

  func send(_ message: [String: Any]) async -> WatchSendResult {
    lock.withLock { _sent.append(message) }
    return replies[message["command"] as? String ?? ""] ?? .accepted
  }
  func requestStatus() async -> WatchStatus? {
    lock.withLock { _statusRequests += 1 }
    return statusReply
  }
  func transfer(_ url: URL, metadata: [String: Any]) {
    lock.withLock {
      _transfers.append((url, metadata))
      if transfersStayOutstanding, let id = metadata["turnId"] as? String {
        _outstanding.insert(id)
      }
    }
  }
  func hasOutstandingTransfer(turnId: String) -> Bool {
    lock.withLock { _outstanding.contains(turnId) }
  }
  func cancelTransfers(turnId: String) {
    lock.withLock {
      _cancelled.append(turnId)
      _outstanding.remove(turnId)
    }
  }
}

final class FakeRecorder: WatchRecorder, @unchecked Sendable {
  private let lock = NSLock()
  var permission = true
  var startError: Error?
  var stopError: Error?
  var durationMs = 2_300
  private var made = 0
  private var _discarded: [String] = []
  private var _stopped: [String] = []

  var discarded: [String] { lock.withLock { _discarded } }
  var stopped: [String] { lock.withLock { _stopped } }

  func requestPermission() async -> Bool { permission }
  func start() async throws -> WatchMicRecording {
    if let startError { throw startError }
    let n = lock.withLock { () -> Int in
      made += 1
      return made
    }
    return WatchMicRecording(identifier: "T\(n)", input: "Watch mic (MicrophoneBuiltIn)")
  }
  func stop(_ recording: WatchMicRecording) async throws -> (url: URL, durationMs: Int) {
    lock.withLock { _stopped.append(recording.identifier) }
    if let stopError { throw stopError }
    return (URL(fileURLWithPath: "/tmp/\(recording.identifier).m4a"), durationMs)
  }
  func discard(_ recording: WatchMicRecording) async {
    lock.withLock { _discarded.append(recording.identifier) }
  }
}

final class FakeClips: WatchClips, @unchecked Sendable {
  private let lock = NSLock()
  private var files: Set<String> = []
  private var pending: PendingWatchTurn?
  private var dismissed: Double = 0
  var makeDurableError: Error?

  func add(_ path: String) { lock.withLock { _ = files.insert(path) } }
  var paths: Set<String> { lock.withLock { files } }
  var saved: PendingWatchTurn? { lock.withLock { pending } }
  func seed(_ turn: PendingWatchTurn) {
    lock.withLock {
      pending = turn
      files.insert(turn.path)
    }
  }

  func makeDurable(_ url: URL, id: String) async throws -> URL {
    if let makeDurableError { throw makeDurableError }
    let durable = "/durable/\(id).m4a"
    lock.withLock { _ = files.insert(durable) }
    return URL(fileURLWithPath: durable)
  }
  func exists(_ path: String) -> Bool { lock.withLock { files.contains(path) } }
  func remove(_ path: String) { lock.withLock { _ = files.remove(path) } }
  func loadPending() -> PendingWatchTurn? { lock.withLock { pending } }
  func savePending(_ turn: PendingWatchTurn?) { lock.withLock { pending = turn } }
  var dismissedErrorRevision: Double {
    get { lock.withLock { dismissed } }
    set { lock.withLock { dismissed = newValue } }
  }
}

final class FakeHaptics: WatchHaptics, @unchecked Sendable {
  private let lock = NSLock()
  private var _played: [WatchHaptic] = []
  var played: [WatchHaptic] { lock.withLock { _played } }
  func play(_ haptic: WatchHaptic) { lock.withLock { _played.append(haptic) } }
}

struct WatchBoom: LocalizedError {
  let message: String
  var errorDescription: String? { message }
}

@MainActor
final class WatchRig {
  let link = FakeLink()
  let recorder = FakeRecorder()
  let clips = FakeClips()
  let haptics = FakeHaptics()
  let model: WatchModel

  init(
    timing: WatchTiming = WatchTiming(
      conversationChangeShown: 0.05, noticeShown: 0.05, conversationChangeTimeout: 0.15),
    telemetry: Telemetry = NoTelemetry()
  ) {
    model = WatchModel(
      link: link, recorder: recorder, clips: clips, haptics: haptics, timing: timing, log: { _ in },
      telemetry: telemetry)
  }

  func start() { model.start() }

  func until(_ seconds: Double = 3, _ condition: () -> Bool) async -> Bool {
    let end = Date().addingTimeInterval(seconds)
    while Date() < end {
      if condition() { return true }
      try? await Task.sleep(nanoseconds: 5_000_000)
    }
    return condition()
  }

  /// A snapshot from the phone.
  func phone(
    _ state: ConversationState, _ phase: ProcessingPhase = .idle, revision: Double,
    error: WatchErrorKind? = nil, conversation: WatchConversation? = nil
  ) {
    link.emit(
      .status(
        WatchStatus(
          conversationState: state, processingPhase: phase, phoneLinkState: .connected,
          errorMessage: nil,
          errorKind: error, revision: revision, activeConversation: conversation)))
  }
}

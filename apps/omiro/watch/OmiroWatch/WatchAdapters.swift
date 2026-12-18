import AVFoundation
import Foundation
import WatchLinkModel
import WatchRuntime
import WatchConnectivity
import WatchKit

// The real versions of the ports `WatchModel` needs: the WatchConnectivity session, the Watch
// microphone, the disk and the haptic engine. None of the Watch's decisions are made here.

// Swift: the real `WatchLink` (see thames-core Watch/WatchPorts.swift) built on WatchConnectivity.
// WCSession reports things through delegate callbacks on its own queue; each callback here just
// `yield`s an event into an AsyncStream, which `WatchModel` reads on the main actor. Turning
// callbacks into one ordered stream is the pattern used throughout the project.
/// WatchConnectivity as a `WatchLink`. Callbacks arrive on its own queue, so they are turned into
/// events the model reads on the main actor.
final class SessionLink: NSObject, WatchLink, WCSessionDelegate, @unchecked Sendable {
  let events: AsyncStream<WatchLinkEvent>
  private let feed: AsyncStream<WatchLinkEvent>.Continuation

  // Swift: `var captured: ...Continuation!` is an implicitly unwrapped optional: declared empty and
  // assigned inside the stream's closure. It is a workaround to get hold of the continuation before
  // `super.init()`, because Swift requires all stored properties to be set before calling `super`.
  override init() {
    var captured: AsyncStream<WatchLinkEvent>.Continuation!
    events = AsyncStream { captured = $0 }
    feed = captured
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  var info: WatchLinkInfo {
    guard WCSession.isSupported() else {
      return WatchLinkInfo(
        isSupported: false, isActivated: false, isReachable: false, isCompanionInstalled: false)
    }
    let session = WCSession.default
    return WatchLinkInfo(
      isSupported: true,
      isActivated: session.activationState == .activated,
      isReachable: session.isReachable,
      isCompanionInstalled: session.isCompanionAppInstalled)
  }

  var latestStatus: WatchStatus? {
    guard let payload = WCSession.default.receivedApplicationContext["status"] as? [String: Any]
    else { return nil }
    return WatchStatus(payload: payload)
  }

  // Swift: `withCheckedContinuation` converts the callback pair (replyHandler / errorHandler) into
  // an `await`-able result.
  func send(_ message: [String: Any]) async -> WatchSendResult {
    await withCheckedContinuation { continuation in
      WCSession.default.sendMessage(
        message,
        replyHandler: { reply in
          continuation.resume(returning: reply["accepted"] as? Bool == true ? .accepted : .rejected)
        },
        errorHandler: { _ in
          continuation.resume(returning: .failed)
        })
    }
  }

  func requestStatus() async -> WatchStatus? {
    await withCheckedContinuation { continuation in
      WCSession.default.sendMessage(
        ["command": "request-status"],
        replyHandler: { reply in
          let payload = reply["status"] as? [String: Any]
          continuation.resume(returning: payload.flatMap(WatchStatus.init(payload:)))
        },
        errorHandler: { _ in
          continuation.resume(returning: nil)
        })
    }
  }

  func transfer(_ url: URL, metadata: [String: Any]) {
    WCSession.default.transferFile(url, metadata: metadata)
  }

  func hasOutstandingTransfer(turnId: String) -> Bool {
    WCSession.default.outstandingFileTransfers.contains {
      ($0.file.metadata?["turnId"] as? String) == turnId
    }
  }

  func cancelTransfers(turnId: String) {
    for transfer in WCSession.default.outstandingFileTransfers
    where (transfer.file.metadata?["turnId"] as? String) == turnId {
      transfer.cancel()
    }
  }

  // MARK: WCSessionDelegate

  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    feed.yield(.activated(failed: error != nil))
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    feed.yield(.reachabilityChanged)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    _ = handle(message)
  }

  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    replyHandler(["accepted": handle(message)])
  }

  /// True if the message was one the Watch understands.
  private func handle(_ message: [String: Any]) -> Bool {
    if message["command"] as? String == "retry-watch-delivery" {
      feed.yield(.retryDelivery)
      return true
    }
    guard let payload = message["status"] as? [String: Any],
      let incoming = WatchStatus(payload: payload)
    else { return false }
    feed.yield(.status(incoming))
    return true
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
    guard let command = userInfo["command"] as? String, let turnId = userInfo["turnId"] as? String
    else { return }
    feed.yield(.clipNote(command: command, turnId: turnId))
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any])
  {
    // Saved so the next cold launch has it before the phone has said anything.
    if let style = applicationContext[CheckingStyle.key] as? String {
      UserDefaults.standard.set(style, forKey: CheckingStyle.key)
    }
    guard let payload = applicationContext["status"] as? [String: Any],
      let incoming = WatchStatus(payload: payload)
    else { return }
    feed.yield(.status(incoming))
  }

  func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
    feed.yield(
      .transferFinished(
        turnId: fileTransfer.file.metadata?["turnId"] as? String, failed: error != nil))
  }
}

// Swift: the Watch microphone. Recording and file work run on a private serial `DispatchQueue`
// so the UI thread stays free. `lock.withLock { ... }` runs a block while holding the lock.
// `AVAudioRecorder` settings are a dictionary of format keys: AAC, 16 kHz, mono keeps clips small.
/// The Watch microphone, recording small AAC clips.
final class MicRecorder: WatchRecorder, @unchecked Sendable {
  private struct Active {
    let recorder: AVAudioRecorder
    let url: URL
  }

  // File and recorder operations can take time, so keep them off the UI thread.
  private let queue = DispatchQueue(label: "com.thames.watch.audio", qos: .userInitiated)
  private let lock = NSLock()
  private var active: [String: Active] = [:]

  func requestPermission() async -> Bool {
    await withCheckedContinuation { continuation in
      AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
    }
  }

  func start() async throws -> WatchMicRecording {
    try await withCheckedThrowingContinuation { continuation in
      queue.async {
        do {
          let session = AVAudioSession.sharedInstance()
          try session.setCategory(.record, mode: .default, options: [])
          try session.setActive(true)
          let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("omiro-watch-\(UUID().uuidString).m4a")
          let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 16_000,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
          ]
          let recorder = try AVAudioRecorder(url: url, settings: settings)
          guard recorder.prepareToRecord(), recorder.record() else {
            throw NSError(
              domain: "OmiroWatchAudio", code: 1,
              userInfo: [NSLocalizedDescriptionKey: "The Watch recorder refused to start."])
          }
          let identifier = UUID().uuidString
          self.lock.withLock { self.active[identifier] = Active(recorder: recorder, url: url) }
          let input = session.currentRoute.inputs.map { "\($0.portName) (\($0.portType.rawValue))" }
            .joined(separator: ", ")
          continuation.resume(returning: WatchMicRecording(identifier: identifier, input: input))
        } catch {
          try? AVAudioSession.sharedInstance().setActive(
            false, options: .notifyOthersOnDeactivation)
          continuation.resume(throwing: error)
        }
      }
    }
  }

  func stop(_ recording: WatchMicRecording) async throws -> (url: URL, durationMs: Int) {
    try await withCheckedThrowingContinuation { continuation in
      queue.async {
        guard
          let taken = self.lock.withLock({ self.active.removeValue(forKey: recording.identifier) })
        else {
          continuation.resume(
            throwing: NSError(
              domain: "OmiroWatchAudio", code: 2,
              userInfo: [NSLocalizedDescriptionKey: "The recording was already stopped."]))
          return
        }
        let durationMs = Int((taken.recorder.currentTime * 1_000).rounded())
        taken.recorder.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        continuation.resume(returning: (taken.url, durationMs))
      }
    }
  }

  func discard(_ recording: WatchMicRecording) async {
    await withCheckedContinuation { continuation in
      queue.async {
        if let taken = self.lock.withLock({ self.active.removeValue(forKey: recording.identifier) })
        {
          taken.recorder.stop()
          try? FileManager.default.removeItem(at: taken.url)
        }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        continuation.resume()
      }
    }
  }
}

// Swift: `UserDefaults` is the Watch's tiny key-value store for small settings (like
// localStorage). It keeps values in an in-memory cache and the system saves them to disk
// asynchronously, so reads are fast but a write is not guaranteed on disk the instant it returns.
// The `var dismissedErrorRevision` with `get { }` and `set { }` is a computed property with a
// setter: `newValue` is the assigned value.
/// Saved clips in Application Support, and what the Watch remembers in UserDefaults.
final class DiskClips: WatchClips, @unchecked Sendable {
  private let pendingKey = "Omiro.pendingWatchTurn.v1"
  private let dismissedKey = "Omiro.dismissedProcessingErrorRevision.v1"

  func makeDurable(_ url: URL, id: String) async throws -> URL {
    let base = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    )
    .appendingPathComponent("Omiro/WatchRecordings", isDirectory: true)
    try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var directory = base
    try directory.setResourceValues(values)
    let durable = base.appendingPathComponent("\(id).m4a")
    if FileManager.default.fileExists(atPath: durable.path) {
      try FileManager.default.removeItem(at: durable)
    }
    try FileManager.default.moveItem(at: url, to: durable)
    return durable
  }

  func exists(_ path: String) -> Bool { FileManager.default.fileExists(atPath: path) }
  func remove(_ path: String) { try? FileManager.default.removeItem(atPath: path) }

  func loadPending() -> PendingWatchTurn? {
    guard let data = UserDefaults.standard.data(forKey: pendingKey) else { return nil }
    return try? JSONDecoder().decode(PendingWatchTurn.self, from: data)
  }

  func savePending(_ turn: PendingWatchTurn?) {
    guard let turn, let data = try? JSONEncoder().encode(turn) else {
      UserDefaults.standard.removeObject(forKey: pendingKey)
      return
    }
    UserDefaults.standard.set(data, forKey: pendingKey)
  }

  var dismissedErrorRevision: Double {
    get { UserDefaults.standard.double(forKey: dismissedKey) }
    set { UserDefaults.standard.set(newValue, forKey: dismissedKey) }
  }
}

// Swift: maps the app's own `WatchHaptic` enum to Apple's `WKHapticType`; `let type: WKHapticType`
// is assigned in each switch branch before use.
final class WristHaptics: WatchHaptics, @unchecked Sendable {
  func play(_ haptic: WatchHaptic) {
    let type: WKHapticType
    switch haptic {
    case .click: type = .click
    case .start: type = .start
    case .stop: type = .stop
    case .success: type = .success
    case .failure: type = .failure
    }
    WKInterfaceDevice.current().play(type)
  }
}

// Swift: the Watch's composition root. It builds the model with the real adapters.
/// The Watch's model with its real ports, started.
@MainActor
func makeWatchModel() -> WatchModel {
  let model = WatchModel(
    link: SessionLink(), recorder: MicRecorder(), clips: DiskClips(), haptics: WristHaptics(),
    log: { NSLog("Omiro Watch %@", $0) })
  model.start()
  #if DEBUG
    seedDemo(model)
  #endif
  return model
}

#if DEBUG
  /// `-OmiroDemoConversations` seeds sample conversations so the pill and switcher can be checked on a
  /// simulator that has no phone behind it. `-OmiroDemoState idle|listening|thinking|speaking|paused|voicing` pins the
  /// screen to one state for screenshots.
  @MainActor
  private func seedDemo(_ model: WatchModel) {
    let arguments = ProcessInfo.processInfo.arguments
    var status = model.status
    if arguments.contains("-OmiroDemoConversations") {
      let now = Date().timeIntervalSince1970 * 1000
      status.activeConversation = WatchConversation(
        id: "demo-1", title: "Planning the week", updatedAt: now)
      status.recentConversations = [
        WatchConversation(id: "demo-1", title: "Planning the week", updatedAt: now),
        WatchConversation(
          id: "demo-2", title: "River tides and the moon", updatedAt: now - 5 * 3_600_000),
        WatchConversation(
          id: "demo-3",
          title: "A long title to check truncation in the conversation switcher",
          updatedAt: now - 2 * 86_400_000),
      ]
      model.showDemo(status)
    }
    if let flag = arguments.firstIndex(of: "-OmiroDemoState"), flag + 1 < arguments.count {
      status.phoneLinkState = .connected
      switch arguments[flag + 1] {
      case "listening": status.conversationState = .listening
      case "thinking":
        status.conversationState = .thinking
        status.processingPhase = .responding
      case "transcribing":
        status.conversationState = .thinking
        status.processingPhase = .transcribing
      case "modelthinking":
        status.conversationState = .thinking
        status.processingPhase = .thinking
      case "speaking":
        status.conversationState = .speaking
        status.processingPhase = .playing
      case "voicing":
        status.conversationState = .thinking
        status.processingPhase = .synthesizing
      case "paused":
        status.conversationState = .speaking
        status.processingPhase = .playing
        status.playbackPaused = true
      default: break
      }
      model.showDemo(status)
    }
  }
#endif

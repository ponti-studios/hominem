import AVFoundation
import Foundation
import WatchLinkModel
import WatchRuntime
import WatchConnectivity
import WatchKit


final class SessionLink: NSObject, WatchLink, WCSessionDelegate, @unchecked Sendable {
  let events: AsyncStream<WatchLinkEvent>
  private let feed: AsyncStream<WatchLinkEvent>.Continuation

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

final class MicRecorder: WatchRecorder, @unchecked Sendable {
  private struct Active {
    let recorder: AVAudioRecorder
    let url: URL
  }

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

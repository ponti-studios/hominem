import ExpoModulesCore
import Foundation
import UIKit
import WatchConnectivity

private let commandEvent = "onCommand"
private let recordingEvent = "onRecording"
private let pendingDirectoryName = "Omiro/PendingWatchRecordings"
private let receivedTurnIDsKey = "Omiro.Watch.receivedTurnIDs.v1"
private let completedTurnIDsKey = "Omiro.Watch.completedTurnIDs.v1"

private enum WatchBridgeError: LocalizedError {
  case watchUnreachable

  var errorDescription: String? {
    switch self {
    case .watchUnreachable:
      return "The Watch is not currently reachable."
    }
  }
}

public class OmiroWatchBridgeModule: Module {
  private let bridge = WatchBridgeSession()

  public func definition() -> ModuleDefinition {
    Name("OmiroWatchBridge")

    Events(commandEvent, recordingEvent)

    OnStartObserving {
      self.bridge.activate()
      self.bridge.setEventSink { [weak self] event, payload in
        DispatchQueue.main.async {
          self?.sendEvent(event, payload)
        }
      }
    }

    OnStopObserving {
      self.bridge.setEventSink(nil)
    }

    Function("activate") {
      self.bridge.activate()
    }

    Function("getLinkState") { () -> String in
      self.bridge.linkState
    }

    Function("setStatus") { (status: [String: Any]) in
      self.bridge.setStatus(status)
    }

    AsyncFunction("sendCommandToWatch") { (command: String) async throws in
      try await self.bridge.sendCommandToWatch(command)
    }

    Function("completeRecording") { (turnId: String) in
      self.bridge.completeRecording(turnID: turnId)
    }

    Function("discardRecording") { (turnId: String) in
      self.bridge.discardRecording(turnID: turnId)
    }

    Function("endProcessing") { (taskIdentifier: String) in
      self.bridge.endProcessingTask(taskIdentifier)
    }
  }
}

private final class WatchBridgeSession: NSObject, WCSessionDelegate, @unchecked Sendable {
  private let lock = NSLock()
  private var eventSink: ((String, [String: Any]) -> Void)?
  private var pendingCommands: [String] = []
  private var pendingRecordings: [[String: Any]] = []
  private var dispatchedRecordingTurnIDs = Set<String>()
  private var recoveredPendingRecordings = false
  private var latestStatus: [String: Any] = [
    "conversationState": "IDLE",
    "processingPhase": "idle",
    "phoneLinkState": "CONNECTING",
    "deliveryState": "NONE",
  ]
  private var sendGeneration = 0
  private var activated = false
  private var cancelledTurnIDs = Set<String>()
  private var receivedTurnIDs: Set<String> = Set(
    UserDefaults.standard.stringArray(forKey: receivedTurnIDsKey) ?? [])
  private var completedTurnIDs: Set<String> = Set(
    UserDefaults.standard.stringArray(forKey: completedTurnIDsKey) ?? [])
  private var processingTasks: [String: UIBackgroundTaskIdentifier] = [:]

  var linkState: String {
    guard WCSession.isSupported() else { return "UNAVAILABLE" }
    return Self.phoneLinkState(for: WCSession.default)
  }

  func activate() {
    guard WCSession.isSupported() else { return }
    DispatchQueue.main.async {
      guard !self.activated else { return }
      self.activated = true
      let session = WCSession.default
      session.delegate = self
      session.activate()
    }
  }

  func setEventSink(_ sink: ((String, [String: Any]) -> Void)?) {
    if sink != nil {
      recoverPendingWatchRecordingsIfNeeded()
    }
    lock.lock()
    eventSink = sink
    let commands = pendingCommands
    let recordings = pendingRecordings
    pendingCommands.removeAll()
    pendingRecordings.removeAll()
    lock.unlock()
    guard let sink else { return }
    for command in commands {
      sink(commandEvent, ["command": command])
    }
    for recording in recordings {
      sink(recordingEvent, recording)
    }
  }

  func setStatus(_ rawStatus: [String: Any]) {
    let status = Self.sanitize(rawStatus)
    lock.lock()
    latestStatus = status
    sendGeneration += 1
    let generation = sendGeneration
    lock.unlock()
    deliverStatus(generation: generation)
  }

  func sendCommandToWatch(_ command: String) async throws {
    let session = WCSession.default
    guard WCSession.isSupported(), session.activationState == .activated, session.isReachable else {
      throw WatchBridgeError.watchUnreachable
    }
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      session.sendMessage(
        ["command": command],
        replyHandler: { reply in
          if reply["accepted"] as? Bool == true {
            done.resume()
          } else {
            done.resume(
              throwing: NSError(
                domain: "OmiroWatch", code: 2,
                userInfo: [NSLocalizedDescriptionKey: "The Watch did not accept the command."]))
          }
        },
        errorHandler: { error in done.resume(throwing: error) }
      )
    }
  }

  func completeRecording(turnID: String) {
    markCompletedRecording(turnID: turnID)
    removePendingRecordingFiles(turnID: turnID)
  }

  func discardRecording(turnID: String) {
    markCompletedRecording(turnID: turnID)
    removePendingRecordingFiles(turnID: turnID)
    rejectWatchRecording(turnID: turnID, reason: "Discarded on the phone.")
  }

  private func markCompletedRecording(turnID: String) {
    lock.lock()
    completedTurnIDs.insert(turnID)
    if completedTurnIDs.count > 64, let oldest = completedTurnIDs.first {
      completedTurnIDs.remove(oldest)
    }
    UserDefaults.standard.set(
      Array(completedTurnIDs), forKey: completedTurnIDsKey)
    lock.unlock()
  }

  private func removePendingRecordingFiles(turnID: String) {
    let directory = pendingWatchRecordingDirectory()
    guard
      let files = try? FileManager.default.contentsOfDirectory(
        at: directory, includingPropertiesForKeys: nil)
    else { return }
    for metadataURL in files where metadataURL.pathExtension == "json" {
      guard
        let data = try? Data(contentsOf: metadataURL),
        let metadata = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        metadata[WatchBridgeWire.Key.turnId] as? String == turnID
      else { continue }
      if let path = metadata["path"] as? String {
        try? FileManager.default.removeItem(atPath: path)
      }
      try? FileManager.default.removeItem(at: metadataURL)
    }
  }

  func endProcessingTask(_ identifier: String) {
    DispatchQueue.main.async {
      guard let task = self.processingTasks.removeValue(forKey: identifier) else { return }
      UIApplication.shared.endBackgroundTask(task)
    }
  }


  private func deliverStatus(generation: Int) {
    DispatchQueue.main.async {
      guard WCSession.isSupported() else { return }
      let session = WCSession.default
      guard session.activationState == .activated else { return }
      let status = self.statusWithCurrentLink(session)
      self.lock.lock()
      self.latestStatus = status
      self.lock.unlock()
      self.publishContext(session, status: status)
      if session.isReachable {
        self.sendLive(session, status: status, attempt: 1, generation: generation)
      }
    }
  }

  private func statusWithCurrentLink(_ session: WCSession) -> [String: Any] {
    lock.lock()
    var status = latestStatus
    lock.unlock()
    status["phoneLinkState"] = Self.phoneLinkState(for: session)
    return status
  }

  private func publishContext(_ session: WCSession, status: [String: Any]) {
    let context: [String: Any] = [
      "status": status,
      "checkingStyle": UserDefaults.standard.string(forKey: "checkingStyle") ?? "blue",
    ]
    do {
      try session.updateApplicationContext(context)
    } catch {
      NSLog("Could not update Watch application context: %@", error.localizedDescription)
    }
  }

  private func sendLive(
    _ session: WCSession, status: [String: Any], attempt: Int, generation: Int
  ) {
    session.sendMessage(
      ["status": status],
      replyHandler: nil,
      errorHandler: { [weak self] error in
        NSLog("Watch status send failed (try %d): %@", attempt, error.localizedDescription)
        guard attempt < 2 else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
          guard let self, session.isReachable else { return }
          self.lock.lock()
          let current = self.sendGeneration
          self.lock.unlock()
          guard current == generation else { return }
          self.sendLive(session, status: status, attempt: attempt + 1, generation: generation)
        }
      })
  }


  private func queueOrEmitCommand(_ command: String) {
    lock.lock()
    let sink = eventSink
    if sink == nil { pendingCommands.append(command) }
    lock.unlock()
    sink?(commandEvent, ["command": command])
  }

  private func handle(message: [String: Any]) -> Bool {
    if message[WatchBridgeWire.Key.command] as? String == WatchBridgeWire.Command.requestStatus.rawValue {
      return true
    }
    guard let command = message[WatchBridgeWire.Key.command] as? String else { return false }
    let cancelTurnID = message["cancelTurnId"] as? String
    let turnID = message[WatchBridgeWire.Key.turnId] as? String
    let conversationID = message["conversationId"] as? String
    if let cancelTurnID { rememberCancelledTurn(cancelTurnID) }
    let forwarded =
      conversationID.map { "\(command):\($0)" }
      ?? cancelTurnID.map { "\(command):\($0)" }
      ?? turnID.map { "\(command):\($0)" }
      ?? command
    DispatchQueue.main.async {
      self.queueOrEmitCommand(forwarded)
    }
    return true
  }

  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    if message[WatchBridgeWire.Key.command] as? String == WatchBridgeWire.Command.requestStatus.rawValue {
      let status = statusWithCurrentLink(session)
      replyHandler(["accepted": true, "status": status])
      return
    }
    let accepted = handle(message: message)
    replyHandler(["accepted": accepted])
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    _ = handle(message: message)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
  }


  func session(
    _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState,
    error: Error?
  ) {
    lock.lock()
    sendGeneration += 1
    let generation = sendGeneration
    lock.unlock()
    deliverStatus(generation: generation)
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    lock.lock()
    sendGeneration += 1
    let generation = sendGeneration
    lock.unlock()
    deliverStatus(generation: generation)
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }


  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    guard file.metadata?[WatchBridgeWire.Key.kind] as? String == WatchBridgeWire.voiceTurnKind else {
      NSLog("Ignoring Watch file without a voice-turn kind.")
      return
    }
    let turnID = file.metadata?[WatchBridgeWire.Key.turnId] as? String
    if let turnID, isCompletedTurn(turnID) {
      acknowledgeWatchRecording(turnID: turnID)
      try? FileManager.default.removeItem(at: file.fileURL)
      return
    }
    if let turnID, consumeCancelledTurn(turnID) {
      try? FileManager.default.removeItem(at: file.fileURL)
      return
    }
    if let turnID, !claimTurn(turnID) {
      if hasDurableWatchRecording(turnID: turnID) {
        acknowledgeWatchRecording(turnID: turnID)
        try? FileManager.default.removeItem(at: file.fileURL)
        return
      }
      releaseTurn(turnID)
      guard claimTurn(turnID) else { return }
    }

    let source = file.fileURL
    let input = file.metadata?["input"] as? String ?? "Apple Watch microphone"
    let durationMs = (file.metadata?["durationMs"] as? NSNumber)?.intValue ?? 0
    let stableID = (turnID ?? UUID().uuidString).replacingOccurrences(
      of: "[^A-Za-z0-9-]", with: "-", options: .regularExpression)
    let directory = pendingWatchRecordingDirectory()
    let destination = directory.appendingPathComponent("\(stableID).m4a")
    let metadataURL = directory.appendingPathComponent("\(stableID).json")
    do {
      try FileManager.default.createDirectory(
        at: directory, withIntermediateDirectories: true,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
      if FileManager.default.fileExists(atPath: destination.path) {
        try FileManager.default.removeItem(at: destination)
      }
      try FileManager.default.copyItem(at: source, to: destination)
      let durableMetadata: [String: Any] = [
        "path": destination.path,
        "uri": destination.absoluteString,
        "input": input,
        "durationMs": durationMs,
        "turnId": turnID ?? stableID,
      ]
      let metadataData = try JSONSerialization.data(
        withJSONObject: durableMetadata, options: [.sortedKeys])
      try metadataData.write(to: metadataURL, options: .atomic)
      try FileManager.default.setAttributes(
        [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
        ofItemAtPath: destination.path)
      try FileManager.default.setAttributes(
        [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
        ofItemAtPath: metadataURL.path)
    } catch {
      NSLog("Could not copy Watch recording: %@", error.localizedDescription)
      if let turnID {
        releaseTurn(turnID)
        rejectWatchRecording(turnID: turnID, reason: error.localizedDescription)
      }
      return
    }

    if let turnID { acknowledgeWatchRecording(turnID: turnID) }

    DispatchQueue.main.async {
      let token = UUID().uuidString
      let task = UIApplication.shared.beginBackgroundTask(
        withName: "Process Omiro Watch recording"
      ) { [weak self] in
        guard let self else { return }
        self.endProcessingTask(token)
      }
      if task != .invalid { self.processingTasks[token] = task }
      var recording: [String: Any] = [
        "path": destination.path,
        "uri": destination.absoluteString,
        "input": input,
        "durationMs": durationMs,
        "taskIdentifier": token,
      ]
      if let turnID { recording["turnId"] = turnID }
      self.lock.lock()
      let sink = self.eventSink
      let reserved = Self.reserveRecordingForDispatch(
        recording["turnId"] as? String, in: &self.dispatchedRecordingTurnIDs)
      if sink == nil && reserved {
        self.pendingRecordings.append(recording)
      }
      self.lock.unlock()
      if let sink, reserved {
        sink(recordingEvent, recording)
      }
    }
  }

  private func pendingWatchRecordingDirectory() -> URL {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return base.appendingPathComponent(pendingDirectoryName, isDirectory: true)
  }

  private func recoverPendingWatchRecordingsIfNeeded() {
    lock.lock()
    guard !recoveredPendingRecordings else {
      lock.unlock()
      return
    }
    recoveredPendingRecordings = true
    lock.unlock()

    let directory = pendingWatchRecordingDirectory()
    guard
      let files = try? FileManager.default.contentsOfDirectory(
        at: directory, includingPropertiesForKeys: nil)
    else { return }

    var recovered: [[String: Any]] = []
    for metadataURL in files.sorted(by: { $0.path < $1.path }) where metadataURL.pathExtension == "json" {
      guard
        let data = try? Data(contentsOf: metadataURL),
        var metadata = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        let path = metadata["path"] as? String,
        FileManager.default.fileExists(atPath: path)
      else { continue }
      let fallbackID = metadataURL.deletingPathExtension().lastPathComponent
      let turnID = metadata["turnId"] as? String ?? fallbackID
      if isCompletedTurn(turnID) {
        try? FileManager.default.removeItem(atPath: path)
        try? FileManager.default.removeItem(at: metadataURL)
        continue
      }
      metadata["turnId"] = turnID
      metadata["path"] = path
      metadata["uri"] = metadata["uri"] as? String ?? URL(fileURLWithPath: path).absoluteString
      metadata["input"] = metadata["input"] as? String ?? "Apple Watch microphone"
      metadata["durationMs"] = metadata["durationMs"] ?? 0
      recovered.append(metadata)
    }

    lock.lock()
    for recording in recovered {
      guard
        Self.reserveRecordingForDispatch(
          recording["turnId"] as? String, in: &self.dispatchedRecordingTurnIDs)
      else { continue }
      self.pendingRecordings.append(recording)
    }
    lock.unlock()
  }

  private static func reserveRecordingForDispatch(
    _ turnID: String?, in dispatched: inout Set<String>
  ) -> Bool {
    guard let turnID else { return true }
    if dispatched.contains(turnID) { return false }
    dispatched.insert(turnID)
    if dispatched.count > 128, let oldest = dispatched.first {
      dispatched.remove(oldest)
    }
    return true
  }

  private func hasDurableWatchRecording(turnID: String) -> Bool {
    let directory = pendingWatchRecordingDirectory()
    guard
      let files = try? FileManager.default.contentsOfDirectory(
        at: directory, includingPropertiesForKeys: nil)
    else { return false }
    return files.contains { metadataURL in
      guard metadataURL.pathExtension == "json",
        let data = try? Data(contentsOf: metadataURL),
        let metadata = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        metadata[WatchBridgeWire.Key.turnId] as? String == turnID,
        let path = metadata["path"] as? String
      else { return false }
      return FileManager.default.fileExists(atPath: path)
    }
  }

  private func rememberCancelledTurn(_ identifier: String) {
    lock.lock()
    defer { lock.unlock() }
    if cancelledTurnIDs.count >= 32, let oldest = cancelledTurnIDs.first {
      cancelledTurnIDs.remove(oldest)
    }
    cancelledTurnIDs.insert(identifier)
  }

  private func consumeCancelledTurn(_ identifier: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return cancelledTurnIDs.remove(identifier) != nil
  }

  private func claimTurn(_ identifier: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    guard !receivedTurnIDs.contains(identifier) else { return false }
    receivedTurnIDs.insert(identifier)
    if receivedTurnIDs.count > 64, let oldest = receivedTurnIDs.first {
      receivedTurnIDs.remove(oldest)
    }
    UserDefaults.standard.set(Array(receivedTurnIDs), forKey: receivedTurnIDsKey)
    return true
  }

  private func releaseTurn(_ identifier: String) {
    lock.lock()
    defer { lock.unlock() }
    receivedTurnIDs.remove(identifier)
    UserDefaults.standard.set(Array(receivedTurnIDs), forKey: receivedTurnIDsKey)
  }

  private func isCompletedTurn(_ identifier: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return completedTurnIDs.contains(identifier)
  }

  private func acknowledgeWatchRecording(turnID: String) {
    WCSession.default.transferUserInfo([
      WatchBridgeWire.Key.command: WatchBridgeWire.Command.watchRecordingReceived.rawValue,
      WatchBridgeWire.Key.turnId: turnID,
    ])
  }

  private func rejectWatchRecording(turnID: String, reason: String) {
    WCSession.default.transferUserInfo([
      WatchBridgeWire.Key.command: WatchBridgeWire.Command.watchRecordingRejected.rawValue,
      WatchBridgeWire.Key.turnId: turnID, WatchBridgeWire.Key.reason: reason,
    ])
  }

  private static func phoneLinkState(for session: WCSession) -> String {
    guard session.activationState == .activated else { return "CONNECTING" }
    guard session.isPaired, session.isWatchAppInstalled else { return "UNAVAILABLE" }
    return session.isReachable ? "CONNECTED" : "WAITING"
  }

  private static func sanitize(_ value: Any) -> Any {
    if value is NSNull { return NSNull() }
    if let dictionary = value as? [String: Any] {
      var clean: [String: Any] = [:]
      for (key, item) in dictionary {
        let sanitized = sanitize(item)
        if !(sanitized is NSNull) { clean[key] = sanitized }
      }
      return clean
    }
    if let array = value as? [Any] {
      return array.map(sanitize)
    }
    return value
  }

  private static func sanitize(_ dictionary: [String: Any]) -> [String: Any] {
    (sanitize(dictionary as Any) as? [String: Any]) ?? [:]
  }
}

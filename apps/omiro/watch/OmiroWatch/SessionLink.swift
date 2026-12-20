import Foundation
import WatchConnectivity
import WatchLinkModel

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
        [WatchWire.Key.command: WatchWire.Command.requestStatus.rawValue],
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
      ($0.file.metadata?[WatchWire.Key.turnId] as? String) == turnId
    }
  }

  func cancelTransfers(turnId: String) {
    for transfer in WCSession.default.outstandingFileTransfers
    where (transfer.file.metadata?[WatchWire.Key.turnId] as? String) == turnId {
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
    if message[WatchWire.Key.command] as? String == WatchWire.Command.retryWatchDelivery.rawValue {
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
    guard let command = userInfo[WatchWire.Key.command] as? String, let turnId = userInfo[WatchWire.Key.turnId] as? String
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
        turnId: fileTransfer.file.metadata?[WatchWire.Key.turnId] as? String, failed: error != nil))
  }
}

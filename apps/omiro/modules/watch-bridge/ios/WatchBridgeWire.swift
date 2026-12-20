import Foundation

/// Mirror of `WatchWire` in `watch/OmiroWatchCore` (WatchLinkModel). This pod can't import the
/// Watch package, so the strings are repeated here. Change both together.
enum WatchBridgeWire {
  enum Key {
    static let command = "command"
    static let turnId = "turnId"
    static let kind = "kind"
    static let reason = "reason"
  }

  static let voiceTurnKind = "voice-turn"

  enum Command: String {
    case requestStatus = "request-status"
    case watchRecordingReceived = "watch-recording-received"
    case watchRecordingRejected = "watch-recording-rejected"
  }
}

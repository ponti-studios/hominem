import Foundation

/// The WatchConnectivity vocabulary shared by the Watch and the iPhone bridge.
/// The phone side lives in `modules/watch-bridge` (its own pod, so it mirrors these
/// strings in `WatchBridgeWire`). Change both together.
public enum WatchWire {
  public enum Key {
    public static let command = "command"
    public static let turnId = "turnId"
    public static let kind = "kind"
    public static let input = "input"
    public static let durationMs = "durationMs"
    public static let filename = "filename"
    public static let conversationId = "conversationId"
    public static let cancelTurnId = "cancelTurnId"
    public static let reason = "reason"
  }

  public static let voiceTurnKind = "voice-turn"

  public enum Command: String, Sendable {
    case requestStatus = "request-status"
    case retryWatchDelivery = "retry-watch-delivery"
    case stopPhoneRecording = "stop-phone-recording"
    case togglePause = "toggle-pause"
    case interruptAndRecord = "interrupt-and-record"
    case newConversation = "new-conversation"
    case switchConversation = "switch-conversation"
    case recordingSubmitted = "recording-submitted"
    case watchRecordingStarted = "watch-recording-started"
    case watchRecordingCancelled = "watch-recording-cancelled"
    case watchRecordingFailed = "watch-recording-failed"
    case watchRecordingReceived = "watch-recording-received"
    case watchRecordingRejected = "watch-recording-rejected"
    case watchDeliveryQueued = "watch-delivery-queued"
    case watchDeliveryTransferring = "watch-delivery-transferring"
    case watchDeliveryRetry = "watch-delivery-retry"
    case watchDeliveryFailed = "watch-delivery-failed"

    public var isConversationChange: Bool {
      self == .newConversation || self == .switchConversation
    }
  }
}

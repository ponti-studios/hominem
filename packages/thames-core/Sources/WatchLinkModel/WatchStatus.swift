import Foundation

public enum ConversationState: String, Equatable, Sendable {
  case idle = "IDLE"
  case listening = "LISTENING"
  case thinking = "THINKING"
  case speaking = "SPEAKING"
  case error = "ERROR"
}

public enum ProcessingPhase: String, Equatable, Sendable {
  case idle
  case stopping
  case transcribing
  case thinking
  case responding
  case synthesizing
  case playing
}

public enum PhoneLinkState: String, Equatable, Sendable {
  case connected = "CONNECTED"
  case connecting = "CONNECTING"
  case waiting = "WAITING"
  case failed = "FAILED"
  case unavailable = "UNAVAILABLE"

  public var label: String {
    switch self {
    case .connected: return "Connected"
    case .connecting: return "Connecting"
    case .waiting: return "Waiting for iPhone"
    case .failed: return "iPhone didn’t respond"
    case .unavailable: return "Unavailable"
    }
  }
}

public enum DeliveryState: String, Equatable, Sendable {
  case none = "NONE"
  case queued = "QUEUED"
  case transferring = "TRANSFERRING"
  case received = "RECEIVED"
  case failed = "FAILED"
}

public enum WatchErrorKind: String, Equatable, Sendable {
  case microphone = "MICROPHONE"
  case delivery = "DELIVERY"
  case phoneCommand = "PHONE_COMMAND"
  case processing = "PROCESSING"
}

public struct WatchConversation: Equatable, Sendable, Identifiable {
  public var id: String
  public var title: String
  public var updatedAt: Double?

  public init(id: String, title: String, updatedAt: Double? = nil) {
    self.id = id
    self.title = title
    self.updatedAt = updatedAt
  }

  init?(payload: [String: Any]) {
    guard let id = payload["id"] as? String, !id.isEmpty,
      let title = payload["title"] as? String
    else { return nil }
    self.init(id: id, title: title, updatedAt: (payload["updatedAt"] as? NSNumber)?.doubleValue)
  }
}

public struct WatchStatus: Equatable, Sendable {
  public var revision: Double?
  public var conversationState: ConversationState
  public var processingPhase: ProcessingPhase
  public var phoneLinkState: PhoneLinkState
  public var deliveryState: DeliveryState
  public var errorKind: WatchErrorKind?
  public var errorMessage: String?
  public var playbackPaused: Bool
  public var offline: Bool
  public var queuedTurns: Int
  public var activeConversation: WatchConversation?
  public var recentConversations: [WatchConversation]

  public init(
    conversationState: ConversationState,
    processingPhase: ProcessingPhase,
    phoneLinkState: PhoneLinkState,
    errorMessage: String?,
    deliveryState: DeliveryState = .none,
    errorKind: WatchErrorKind? = nil,
    revision: Double? = nil,
    playbackPaused: Bool = false,
    offline: Bool = false,
    queuedTurns: Int = 0,
    activeConversation: WatchConversation? = nil,
    recentConversations: [WatchConversation] = []
  ) {
    self.revision = revision
    self.conversationState = conversationState
    self.processingPhase = processingPhase
    self.phoneLinkState = phoneLinkState
    self.deliveryState = deliveryState
    self.errorKind = errorKind
    self.errorMessage = errorMessage
    self.playbackPaused = playbackPaused
    self.offline = offline
    self.queuedTurns = queuedTurns
    self.activeConversation = activeConversation
    self.recentConversations = recentConversations
  }

  public init?(payload: [String: Any]) {
    guard
      let stateValue = payload["conversationState"] as? String,
      let state = ConversationState(rawValue: stateValue),
      let phaseValue = payload["processingPhase"] as? String,
      let phase = ProcessingPhase(rawValue: phaseValue),
      let linkValue = payload["phoneLinkState"] as? String,
      let link = PhoneLinkState(rawValue: linkValue)
    else { return nil }

    conversationState = state
    processingPhase = phase
    phoneLinkState = link
    deliveryState = DeliveryState(rawValue: payload["deliveryState"] as? String ?? "NONE") ?? .none
    errorKind = WatchErrorKind(rawValue: payload["errorKind"] as? String ?? "")
    errorMessage = payload["errorMessage"] as? String
    playbackPaused = payload["playbackPaused"] as? Bool ?? false
    offline = payload["offline"] as? Bool ?? false
    queuedTurns = (payload["queuedTurns"] as? NSNumber)?.intValue ?? 0
    revision = (payload["revision"] as? NSNumber)?.doubleValue
    activeConversation = (payload["conversation"] as? [String: Any]).flatMap(
      WatchConversation.init(payload:))
    recentConversations = (payload["conversations"] as? [[String: Any]] ?? []).compactMap(
      WatchConversation.init(payload:))
  }
}

import Foundation

// Swift: these enums are the vocabulary phone and Watch share. Each case can have a different
// raw string (`case idle = "IDLE"`), which is the text sent over the wire between the devices.
// A TS equivalent is `enum ConversationState { Idle = 'IDLE', ... }`.
/// The main conversation lifecycle shown by both the phone and Watch.
/// Raw values match the strings sent over WatchConnectivity.
public enum ConversationState: String, Equatable, Sendable {
  case idle = "IDLE"
  case listening = "LISTENING"
  case thinking = "THINKING"
  case speaking = "SPEAKING"
  case error = "ERROR"
}

/// A more detailed step while the conversation is in its thinking state.
public enum ProcessingPhase: String, Equatable, Sendable {
  case idle
  case stopping
  case transcribing
  case thinking
  case responding
  case synthesizing
  case playing
}

/// Phone reachability is separate from conversation progress.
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

/// File delivery only applies to a recording moving from Watch to iPhone.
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

// Swift: `init?(payload:)` is a FAILABLE initializer: the `?` means it can return nil instead of
// an object, like a factory that returns `null` for bad input. `guard let ..., let ... else { return nil }`
// validates the loose dictionary. `self.init(...)` calls the normal initializer once the data is valid.
// `as? String` is a checked cast out of an untyped dictionary value.
/// A conversation the Watch can show or switch to. `updatedAt` is milliseconds
/// since 1970, as sent by the phone; the active conversation may not have one yet.
public struct WatchConversation: Equatable, Sendable, Identifiable {
  public var id: String
  public var title: String
  public var updatedAt: Double?

  public init(id: String, title: String, updatedAt: Double? = nil) {
    self.id = id
    self.title = title
    self.updatedAt = updatedAt
  }

  /// Parses one loose dictionary; an entry without an id and title is dropped.
  init?(payload: [String: Any]) {
    guard let id = payload["id"] as? String, !id.isEmpty,
      let title = payload["title"] as? String
    else { return nil }
    self.init(id: id, title: title, updatedAt: (payload["updatedAt"] as? NSNumber)?.doubleValue)
  }
}

// Swift: the phone sends this to the Watch. WatchConnectivity (Apple's phone <-> watch
// messaging) only carries plain dictionaries, so there is a hand-written `init?(payload:)` that
// reads one, and a `payload` property (Watch.swift in Conversation/) that writes one.
// `NSNumber` is the old Foundation number box that dictionaries hold; `.doubleValue` unwraps it.
/// A snapshot of phone-owned progress plus Watch-visible connection/delivery data.
/// `revision` lets the Watch ignore old messages that arrive after newer ones.
public struct WatchStatus: Equatable, Sendable {
  public var revision: Double?
  public var conversationState: ConversationState
  public var processingPhase: ProcessingPhase
  public var phoneLinkState: PhoneLinkState
  public var deliveryState: DeliveryState
  public var errorKind: WatchErrorKind?
  public var errorMessage: String?
  /// True while the phone's spoken reply is paused.
  public var playbackPaused: Bool
  /// True while the phone has no service, and how many saved turns wait to be sent.
  public var offline: Bool
  public var queuedTurns: Int
  /// The conversation the phone is in, and the most recent others (newest first).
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

  /// Parses the loose dictionary format used by WatchConnectivity.
  /// Required fields fail closed; optional/newer fields receive safe defaults.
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

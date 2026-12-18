import Foundation
import WatchLinkModel

public enum WatchDecisionEvent: Equatable, Sendable {
  case link(LinkEvent, source: TelemetrySource, phase: ProcessingPhase?)
}

public enum WatchEffect: Equatable, Sendable {
  case haptic(WatchHaptic)
  case log(String)
  case telemetry(WatchDecisionEvent)
}

public struct ConversationChange: Equatable, Sendable {
  public let title: String
  public let isNew: Bool
  public init(title: String, isNew: Bool) {
    self.title = title
    self.isNew = isNew
  }
}

public struct PendingConversationChange: Equatable, Sendable {
  public let previousID: String?
  public let isNew: Bool
  public init(previousID: String?, isNew: Bool) {
    self.previousID = previousID
    self.isNew = isNew
  }
}

public func revisionLabel(_ revision: Double) -> String { String(format: "%.0f", revision) }

public enum LaunchCheck: Equatable, Sendable {
  case checking
  case confirmed
  case unconfirmed
}

public struct WatchCore: Equatable, Sendable {
  public var status = WatchStatus(
    conversationState: .idle,
    processingPhase: .idle,
    phoneLinkState: .connecting,
    errorMessage: nil
  )
  public var localErrorMessage: String?
  public var isPreparingToListen = false
  public var conversationChange: ConversationChange?
  public var pendingConversationChange: PendingConversationChange?

  public var isRecording = false
  public var hasPendingTurn = false
  public var hasPendingTransfer = false
  public var pendingTurnID: String?
  public var deferredPhoneStatus: WatchStatus?
  public var lastPhoneStatusRevision: Double = 0
  public var launchCheck = LaunchCheck.confirmed

  public init() {}

  public var state: ConversationState { status.conversationState }
  public var linkState: PhoneLinkState { status.phoneLinkState }

  public var canSwitchConversation: Bool {
    (state == .idle || state == .error) && !isPreparingToListen && status.activeConversation != nil
  }

  public var waitsForService: Bool { state == .idle && (status.offline || status.queuedTurns > 0) }

  public var isChecking: Bool { launchCheck == .checking }

  private func title(for phase: ProcessingPhase) -> String {
    switch phase {
    case .idle: return "Thinking"
    case .stopping: return "Sending"
    case .transcribing: return "Transcribing"
    case .thinking: return "Thinking"
    case .responding: return "Generating"
    case .synthesizing: return "Voicing"
    case .playing: return "Speaking"
    }
  }

  public var title: String {
    if isChecking { return "Checking" }
    if state == .error, status.errorKind == .delivery { return "Not sent" }
    if isPreparingToListen { return "" }
    switch state {
    case .idle: return status.queuedTurns > 0 ? "Saved" : "Ready"
    case .listening: return "Listening"
    case .thinking:
      return title(for: status.processingPhase)
    case .speaking: return status.playbackPaused ? "Paused" : "Speaking"
    case .error: return "Error"
    }
  }

  public var errorLine: String {
    localErrorMessage ?? status.errorMessage ?? "That turn didn’t finish · tap to retry"
  }

  public var actionTitle: String {
    if isPreparingToListen { return "Starting microphone" }
    switch state {
    case .idle: return "Start talking"
    case .listening: return "Stop and send"
    case .thinking, .speaking: return "Interrupt and speak"
    case .error: return status.errorKind == .delivery && hasPendingTurn ? "Retry send" : "Try again"
    }
  }

  public var actionSymbol: String { state == .listening ? "stop.fill" : "mic.fill" }

  public mutating func updateLocal(state: ConversationState, phase: ProcessingPhase, error: String?)
  {
    status.conversationState = state
    status.processingPhase = phase
    status.errorMessage = error
  }

  public mutating func apply(_ incoming: WatchStatus, dismissedErrorRevision: Double)
    -> [WatchEffect]
  {
    if incoming.errorKind == .processing,
      let revision = incoming.revision,
      revision <= dismissedErrorRevision
    {
      status.phoneLinkState = incoming.phoneLinkState
      return [
        .log("ignored acknowledged processing error revision \(revisionLabel(revision))"),
        .telemetry(
          .link(.statusIgnoredAcknowledged, source: .watch, phase: incoming.processingPhase)),
      ]
    }
    if let revision = incoming.revision {
      guard revision > lastPhoneStatusRevision else {
        return [
          .log(
            "ignored stale status revision \(revisionLabel(revision)) (latest \(revisionLabel(lastPhoneStatusRevision)))"
          ),
          .telemetry(.link(.statusIgnoredStale, source: .watch, phase: incoming.processingPhase)),
        ]
      }
      lastPhoneStatusRevision = revision
    }

    var effects: [WatchEffect] = []
    if let conversation = incoming.activeConversation {
      status.activeConversation = conversation
      status.recentConversations = incoming.recentConversations
      effects += completeConversationChange(with: incoming)
    }

    let incomingState =
      incoming.processingPhase == .playing && incoming.conversationState != .error
      ? ConversationState.speaking
      : incoming.conversationState

    if isPreparingToListen {
      status.phoneLinkState = incoming.phoneLinkState
      effects.append(
        .telemetry(.link(.statusHeld, source: .watch, phase: incoming.processingPhase)))
      return effects
    }
    if isRecording && incomingState == .idle {
      status.phoneLinkState = incoming.phoneLinkState
      effects.append(
        .telemetry(.link(.statusHeld, source: .watch, phase: incoming.processingPhase)))
      return effects
    }
    if hasPendingTransfer && incomingState == .idle && incoming.processingPhase == .idle {
      status.phoneLinkState = incoming.phoneLinkState
      deferredPhoneStatus = incoming
      effects.append(
        .telemetry(.link(.statusHeld, source: .watch, phase: incoming.processingPhase)))
      return effects
    }
    deferredPhoneStatus = nil
    if hasPendingTurn && incomingState == .error && incoming.errorKind == .delivery {
      status.phoneLinkState = incoming.phoneLinkState
      effects.append(
        .telemetry(.link(.statusHeld, source: .watch, phase: incoming.processingPhase)))
      return effects
    }
    if hasPendingTurn && status.deliveryState != .none && incoming.processingPhase == .stopping {
      status.phoneLinkState = incoming.phoneLinkState
      status.deliveryState =
        incoming.deliveryState == .none ? status.deliveryState : incoming.deliveryState
      effects.append(
        .telemetry(.link(.statusHeld, source: .watch, phase: incoming.processingPhase)))
      return effects
    }
    if incomingState != .idle || incoming.processingPhase != .idle {
      hasPendingTransfer = false
    }
    if incomingState == .speaking || incomingState == .idle || incomingState == .error
      || (incoming.conversationState == .thinking && incoming.processingPhase != .stopping)
    {
      pendingTurnID = nil
    }
    let previous = status.conversationState
    status.conversationState = incomingState
    status.processingPhase = incoming.processingPhase
    status.revision = incoming.revision
    status.errorMessage = incoming.errorMessage
    let delivered = status.deliveryState == .received && incoming.processingPhase == .stopping
    status.deliveryState = delivered ? .received : incoming.deliveryState
    status.errorKind = incoming.errorKind
    status.playbackPaused = incoming.playbackPaused
    status.offline = incoming.offline
    status.queuedTurns = incoming.queuedTurns
    if linkState != .failed { status.phoneLinkState = incoming.phoneLinkState }
    if incomingState != .error { localErrorMessage = nil }
    effects.append(
      .telemetry(.link(.statusApplied, source: .watch, phase: incoming.processingPhase)))
    effects.append(
      .log(
        "applied status revision \(revisionLabel(incoming.revision ?? -1)): \(incomingState.rawValue)/\(incoming.processingPhase.rawValue)"
      ))
    guard incomingState != previous else { return effects }
    switch incomingState {
    case .listening: effects.append(.haptic(.start))
    case .thinking: effects.append(.haptic(.stop))
    case .error: effects.append(.haptic(.failure))
    case .idle, .speaking: break
    }
    return effects
  }

  public mutating func clipDelivered(ofPendingClip: Bool, dismissedErrorRevision: Double)
    -> [WatchEffect]
  {
    var effects: [WatchEffect] = []
    if ofPendingClip {
      effects.append(
        .telemetry(.link(.clipAcknowledged, source: .watch, phase: status.processingPhase)))
      status.deliveryState = .received
      status.errorKind = nil
      hasPendingTurn = false
      pendingTurnID = nil
      hasPendingTransfer = false
    }
    if let deferred = deferredPhoneStatus {
      deferredPhoneStatus = nil
      lastPhoneStatusRevision = min(lastPhoneStatusRevision, (deferred.revision ?? 0) - 1)
      return effects + apply(deferred, dismissedErrorRevision: dismissedErrorRevision)
    }
    return effects
  }

  private mutating func completeConversationChange(with incoming: WatchStatus) -> [WatchEffect] {
    guard let pending = pendingConversationChange,
      let current = incoming.activeConversation,
      current.id != pending.previousID
    else { return [] }
    pendingConversationChange = nil
    conversationChange = ConversationChange(title: current.title, isNew: pending.isNew)
    return [.haptic(.success)]
  }
}

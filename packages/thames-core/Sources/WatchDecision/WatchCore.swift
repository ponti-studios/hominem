import WatchLinkModel
import Foundation

// Swift: this file is the Watch's BRAIN with no hardware in it, so it is easy to unit test. It is
// a pure state machine: `apply(incomingStatus)` changes the struct and returns a list of effects
// (`WatchEffect`) such as "play this haptic" that the caller carries out. That "return
// instructions instead of doing things" style is like a Redux reducer that returns effects.
/// Content-free diagnostics emitted when the Watch processes a phone snapshot.
public enum WatchDecisionEvent: Equatable, Sendable {
  case link(LinkEvent, source: TelemetrySource, phase: ProcessingPhase?)
}

/// Something the Watch does as a result of a change; the model decides, the Watch performs it.
public enum WatchEffect: Equatable, Sendable {
  case haptic(WatchHaptic)
  case log(String)
  /// Something worth recording for diagnostics (never any content).
  case telemetry(WatchDecisionEvent)
}

/// What the Watch briefly confirms after the phone changes conversation.
public struct ConversationChange: Equatable, Sendable {
  public let title: String
  public let isNew: Bool
  public init(title: String, isNew: Bool) {
    self.title = title
    self.isNew = isNew
  }
}

/// A switch the Watch asked for and is waiting on the phone to confirm.
public struct PendingConversationChange: Equatable, Sendable {
  public let previousID: String?
  public let isNew: Bool
  public init(previousID: String?, isNew: Bool) {
    self.previousID = previousID
    self.isNew = isNew
  }
}

/// A revision (milliseconds since 1970, about 1.8 trillion) for a log line. `Int` is 32 bits on the
/// Watch, so the value is formatted as the Double it is and never narrowed.
public func revisionLabel(_ revision: Double) -> String { String(format: "%.0f", revision) }

/// Whether the Watch's idea of the phone's state has been checked since it launched.
public enum LaunchCheck: Equatable, Sendable {
  /// Asking the phone. The Watch shows no saved state, only that it is checking.
  case checking
  /// The state on screen is current, or the person has acted on it.
  case confirmed
  /// The phone never answered in time; the last state is shown labelled with its age.
  case unconfirmed
}

// Swift: `Equatable` lets tests compare whole states with `==`. `public var status = WatchStatus(...)`
// gives a stored property an initial value inline (no constructor needed).
/// Everything the Watch decides without touching the microphone, the radio or the disk: what the
/// screen says, and how a snapshot from the phone is folded into what the Watch already knows.
/// The Watch app does the recording and the sending, and reports what happened here.
public struct WatchCore: Equatable, Sendable {
  public var status = WatchStatus(
    conversationState: .idle,
    processingPhase: .idle,
    phoneLinkState: .connecting,
    errorMessage: nil
  )
  public var localErrorMessage: String?
  public var isPreparingToListen = false
  /// Shown for a moment after the phone confirms a new or switched conversation.
  public var conversationChange: ConversationChange?
  public var pendingConversationChange: PendingConversationChange?

  /// A microphone recording is in progress on the Watch.
  public var isRecording = false
  /// A saved clip is waiting to reach the phone (so Retry send can send it again).
  public var hasPendingTurn = false
  /// A clip is on its way: the phone's final "idle" may arrive before its acknowledgement.
  public var hasPendingTransfer = false
  public var pendingTurnID: String?
  /// Newest phone snapshot withheld while the clip's delivery acknowledgement was still in flight.
  /// WatchConnectivity does not order application context against user info, so the final idle can
  /// arrive first and is never resent.
  public var deferredPhoneStatus: WatchStatus?
  public var lastPhoneStatusRevision: Double = 0
  /// Starts `.confirmed` so a Watch that never checks (tests, a launch with a saved clip) is unchanged;
  /// `WatchModel.start()` sets `.checking`.
  public var launchCheck = LaunchCheck.confirmed

  public init() {}

  // MARK: What the screen says

  // Swift: `{ status.conversationState }` — a computed property with one expression needs no
  // `return`. Several below (`canSwitchConversation`, `waitsForService`) are derived values, like
  // selectors.
  public var state: ConversationState { status.conversationState }
  public var linkState: PhoneLinkState { status.phoneLinkState }

  /// Conversations change only between turns, so a stray tap cannot cut off a reply that is being
  /// heard. The phone enforces the same rule.
  public var canSwitchConversation: Bool {
    (state == .idle || state == .error) && !isPreparingToListen && status.activeConversation != nil
  }

  /// True while the phone has no service or holds saved turns waiting to go; the Watch shows a calm blue.
  public var waitsForService: Bool { state == .idle && (status.offline || status.queuedTurns > 0) }

  public var isChecking: Bool { launchCheck == .checking }

  // What the Watch calls each step of a turn. Kept here as a small switch; the app draws the
  // matching SF Symbol or SVG asset itself (no generated shape catalog is shared).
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

  /// What an error says under the title. Only an error has words; every other state is the orb and
  /// one word.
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

  // MARK: Local changes

  // Swift: `mutating` is required to change a struct's own properties from a method.
  public mutating func updateLocal(state: ConversationState, phase: ProcessingPhase, error: String?)
  {
    status.conversationState = state
    status.processingPhase = phase
    status.errorMessage = error
  }

  // MARK: Folding in a snapshot from the phone

  // Swift: `-> [WatchEffect]` returns the list of things to do. Notice how many `return effects`
  // early exits there are: each is a "hold this snapshot back for now" rule. Read the comments next
  // to each; they describe real race conditions between two radio channels.
  // `defer`-less style: the function just mutates `status` field by field.
  /// Applies only newer phone snapshots, so delayed messages cannot roll the state back.
  /// `dismissedErrorRevision` is the newest processing error the person has already answered with
  /// Try again: the phone's durable application context replays it after the Watch relaunches.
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
    // Conversation info is independent of the turn's progress, so it is kept current even when the
    // rest of the snapshot is held back below.
    if let conversation = incoming.activeConversation {
      status.activeConversation = conversation
      status.recentConversations = incoming.recentConversations
      effects += completeConversationChange(with: incoming)
    }

    // `playing` means audio is already coming out of the phone. Prefer that phase if a transport
    // delivers the state and phase from adjacent updates.
    let incomingState =
      incoming.processingPhase == .playing && incoming.conversationState != .error
      ? ConversationState.speaking
      : incoming.conversationState

    // The phone can acknowledge an interrupt before Watch permission/audio setup completes. Keep
    // the local startup state authoritative until the mic is live.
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
    // The phone's acknowledgement proved delivery; a snapshot still on its way from before it
    // (WatchConnectivity does not keep its channels in order) must not take that back.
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

  /// The phone confirmed it has the clip. If it had already finished, replay its newest snapshot
  /// instead of showing "Sending" with no later update coming.
  /// `ofPendingClip` is false when the acknowledgement names a clip the Watch no longer holds.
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
    // The Watch does not guess what the phone is doing next: the phase changes only when the phone
    // says so, so "Transcribing" never outlasts the transcription.
    return effects
  }

  // MARK: Conversation changes

  /// Confirms a change once the phone's status names a different conversation.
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

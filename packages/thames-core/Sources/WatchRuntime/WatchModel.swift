import VoiceTelemetry
import WatchLinkModel
import WatchDecision
import Combine
import Foundation

// Swift: WatchModel is the Watch twin of ConversationModel: the class SwiftUI watches, and the
// only place the Watch app's state changes. `@MainActor` again pins it to the UI thread.
// `@Published public private(set) var core` means: SwiftUI re-renders when it changes; anyone can
// READ it; only this class can WRITE it. `private let link: WatchLink` etc. are the injected
// ports from WatchPorts.swift.
/// The Watch app's conversation with the person and the phone: record a clip, save it, send it,
/// wait for the phone's snapshots, switch conversations. What it needs from the outside (the
/// radio, the microphone, the disk, haptics) comes in through ports, so the whole flow is tested
/// with fakes. What the screen says and how a snapshot is folded in is `WatchCore`.
@MainActor
public final class WatchModel: ObservableObject {
  @Published public private(set) var core = WatchCore()
  /// A short message that replaces the hint, such as "Couldn't reach iPhone".
  @Published public private(set) var notice: String?

  private let link: WatchLink
  private let recorder: WatchRecorder
  private let clips: WatchClips
  private let haptics: WatchHaptics
  private let timing: WatchTiming
  private let log: @Sendable (String) -> Void
  private let telemetry: Telemetry

  // Swift: `didSet { core.isRecording = recording != nil }` is a property observer: whenever
  // `recording` is assigned, `core.isRecording` is updated to match. It keeps two values in sync
  // without remembering to do it at every call site.
  private var recording: WatchMicRecording? {
    didSet { core.isRecording = recording != nil }
  }
  private var pendingTurn: PendingWatchTurn? {
    didSet { core.hasPendingTurn = pendingTurn != nil }
  }
  private var shouldRetryPhoneStopCommand = false
  private var listener: Task<Void, Never>?
  /// When the launch check began, for how long it took.
  private var checkStarted: Date?

  // Swift: `log: @escaping @Sendable (String) -> Void = { NSLog("...", $0) }` — a function-typed
  // parameter with a default implementation, so tests can capture log lines and the app logs normally.
  public init(
    link: WatchLink,
    recorder: WatchRecorder,
    clips: WatchClips,
    haptics: WatchHaptics,
    timing: WatchTiming = WatchTiming(),
    log: @escaping @Sendable (String) -> Void = { NSLog("Thames Watch %@", $0) },
    telemetry: Telemetry = NoTelemetry()
  ) {
    self.link = link
    self.recorder = recorder
    self.clips = clips
    self.haptics = haptics
    self.timing = timing
    self.log = log
    self.telemetry = telemetry
  }

  deinit { listener?.cancel() }

  /// Picks up a clip saved before the last launch, then starts listening to the phone link.
  public func start() {
    restorePendingTurn()
    guard link.info.isSupported else {
      core.status.phoneLinkState = .unavailable
      return
    }
    guard listener == nil else { return }
    beginLaunchCheck()
    let events = link.events
    listener = Task { [weak self] in
      for await event in events {
        guard let self else { return }
        self.handle(event)
      }
    }
  }

  /// A Watch that shows the phone's last state as if it were live can be wrong for as long as the
  /// phone is out of reach. So at launch it shows only "Checking" until the phone confirms, or says
  /// "Last seen" if it cannot. A saved clip is the one thing that is certainly true, so it skips this.
  private func beginLaunchCheck() {
    guard let giveUp = timing.checkGiveUp, pendingTurn == nil else { return }
    core.launchCheck = .checking
    checkStarted = Date()
    Task { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(giveUp * 1_000_000_000))
      guard let self, self.core.launchCheck == .checking else { return }
      self.core.launchCheck = .unconfirmed
      self.recordLaunchCheck(.gaveUp)
      self.log("launch check gave up")
    }
  }

  /// Ends the check once the phone has told the Watch something current.
  private func confirmLaunchCheck(_ outcome: LaunchCheckOutcome) {
    guard core.launchCheck != .confirmed else { return }
    let wasChecking = core.launchCheck == .checking
    core.launchCheck = .confirmed
    if wasChecking { recordLaunchCheck(outcome) }
  }

  private func recordLaunchCheck(_ outcome: LaunchCheckOutcome) {
    let ms = checkStarted.map { Date().timeIntervalSince($0) * 1000 } ?? 0
    telemetry.record(.watchLaunchChecked(outcome, ms: ms))
  }

  /// A snapshot the phone stamped just now. A saved one carries the time it was made.
  private func isCurrent(_ status: WatchStatus) -> Bool {
    guard let revision = status.revision else { return false }
    return timing.now() - revision < timing.currentWithin * 1000
  }

  /// Shows a made-up status, for screenshots and simulators with no phone behind them.
  public func showDemo(_ status: WatchStatus) {
    core.launchCheck = .confirmed
    core.status = status
  }

  // MARK: What SwiftUI reads

  // Swift: these one-line computed properties forward to `core`. SwiftUI views read `model.title`
  // and don't need to know `WatchCore` exists.
  public var status: WatchStatus { core.status }
  public var state: ConversationState { core.state }
  public var linkState: PhoneLinkState { core.linkState }
  public var deliveryState: DeliveryState { status.deliveryState }
  public var isPreparingToListen: Bool { core.isPreparingToListen }
  public var conversationChange: ConversationChange? { core.conversationChange }
  public var canRetryDelivery: Bool { pendingTurn != nil }
  public var activeConversation: WatchConversation? { status.activeConversation }
  public var recentConversations: [WatchConversation] { status.recentConversations }
  public var canSwitchConversation: Bool { core.canSwitchConversation }
  public var waitsForService: Bool { core.waitsForService }
  /// The Watch microphone is open, so the screen offers Cancel.
  public var isRecording: Bool { core.isRecording }
  public var title: String { core.title }
  public var errorLine: String { core.errorLine }
  public var actionTitle: String { core.actionTitle }
  public var actionSymbol: String { core.actionSymbol }

  // MARK: The orb

  // Swift: the orb tap. A `switch state` decides what a tap means in each state: stop recording,
  // interrupt, start, or retry. `case .thinking, .speaking:` shares one branch.
  public func tap() {
    log("action tapped in \(state.rawValue) (local recorder: \(recording == nil ? "no" : "yes"))")
    switch state {
    case .listening:
      if recording != nil {
        finishRecording()
      } else {
        // Phone-microphone turns have no local recorder to stop. Reflect the tap now instead of
        // waiting for the phone's snapshot.
        haptics.play(.stop)
        core.updateLocal(state: .thinking, phase: .stopping, error: nil)
        sendPhoneCommand("stop-phone-recording")
      }
    case .thinking, .speaking:
      beginRecording(interrupting: true)
    case .idle:
      beginRecording(interrupting: false)
    case .error:
      dismissCurrentProcessingError()
      if status.errorKind == .delivery, pendingTurn != nil {
        retryPendingTurn()
        return
      }
      if shouldRetryPhoneStopCommand {
        shouldRetryPhoneStopCommand = false
        haptics.play(.click)
        core.updateLocal(state: .thinking, phase: .stopping, error: nil)
        sendPhoneCommand("stop-phone-recording")
      } else {
        beginRecording(interrupting: false)
      }
    }
  }

  /// Backs out of a recording made on the Watch: the clip is deleted and nothing is sent.
  public func cancelRecording() {
    guard let current = recording else { return }
    recording = nil
    haptics.play(.click)
    core.updateLocal(state: .idle, phase: .idle, error: nil)
    sendPhoneCommand("watch-recording-cancelled")
    Task { [recorder] in await recorder.discard(current) }
    log("cancelled the recording")
  }

  /// Pauses or resumes the phone's spoken reply. The phone answers with a fresh status.
  public func togglePause() {
    guard state == .speaking else { return }
    haptics.play(.click)
    // Reflect it now; the phone's snapshot confirms or corrects it.
    core.status.playbackPaused.toggle()
    sendPhoneCommand("toggle-pause")
  }

  /// Pulls the phone's current state. The Watch is often frozen while the phone works, and a pushed
  /// snapshot can be missed or arrive late, so looking at the Watch asks the phone directly.
  public func refreshFromPhone() {
    guard link.info.isActivated else { return }
    if let latest = link.latestStatus { apply(latest) }
    refreshLinkState()
    guard link.info.isReachable else { return }
    Task { [weak self] in
      guard let self else { return }
      var retries = self.timing.pullRetryDelays[...]
      while true {
        if let incoming = await self.link.requestStatus() {
          self.apply(incoming, answeredByPhone: true)
          self.refreshLinkState()
          return
        }
        self.log("status request failed")
        self.telemetry.record(.link(.statusPullFailed, source: .watch, phase: nil))
        // While the launch check is open a missed answer is tried again soon, not at the next poll.
        guard self.core.isChecking, let delay = retries.popFirst() else { return }
        try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
        guard self.core.isChecking, self.link.info.isReachable else { return }
      }
    }
  }

  // MARK: Recording

  // Swift: `Task { [weak self] in guard let self else { return } ... }` is the standard idiom for
  // "do async work that does not keep this object alive just by existing". The task does not own
  // the model while it waits to start. Once the guard passes, `self` is a normal strong reference
  // that holds the model until the end of that scope, including across any `await`s inside it.
  /// Opens the Watch microphone, optionally cancelling phone playback first.
  private func beginRecording(interrupting: Bool) {
    guard !core.isPreparingToListen else { return }
    // The person acted, so what the screen shows is now theirs, not a guess about the phone.
    core.launchCheck = .confirmed
    shouldRetryPhoneStopCommand = false
    core.deferredPhoneStatus = nil
    core.isPreparingToListen = true
    core.localErrorMessage = nil
    core.status.deliveryState = .none
    core.status.errorKind = nil
    // Acknowledge the tap before requesting permission or configuring audio.
    haptics.play(.click)

    if interrupting {
      var metadata: [String: Any] = [:]
      if let id = core.pendingTurnID {
        metadata["cancelTurnId"] = id
        core.pendingTurnID = nil
      }
      cancelPendingTransfer()
      sendPhoneCommand("interrupt-and-record", metadata: metadata)
    }
    Task { [weak self] in
      guard let self else { return }
      guard await self.recorder.requestPermission() else {
        self.core.isPreparingToListen = false
        self.fail(
          "Microphone access is off. Enable it for Thames in Watch Settings, then try again.")
        return
      }
      do {
        let started = try await self.recorder.start()
        self.recording = started
        self.core.hasPendingTransfer = false
        self.core.isPreparingToListen = false
        self.core.localErrorMessage = nil
        self.core.updateLocal(state: .listening, phase: .idle, error: nil)
        self.haptics.play(.start)
        self.sendPhoneCommand("watch-recording-started")
      } catch {
        self.core.isPreparingToListen = false
        self.fail("Could not start the Watch microphone: \(error.localizedDescription)")
      }
    }
  }

  /// Stops capture, saves a durable copy, then queues the transfer to the phone.
  private func finishRecording() {
    guard let current = recording else { return }
    recording = nil
    core.pendingTurnID = current.identifier
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    core.hasPendingTransfer = true
    haptics.play(.stop)
    sendPhoneCommand("recording-submitted", metadata: ["turnId": current.identifier])
    Task { [weak self] in
      guard let self else { return }
      do {
        let stopped = try await self.recorder.stop(current)
        let durable = try await self.clips.makeDurable(stopped.url, id: current.identifier)
        let pending = PendingWatchTurn(
          id: current.identifier, path: durable.path, input: current.input,
          durationMs: stopped.durationMs)
        self.clips.savePending(pending)
        self.pendingTurn = pending
        self.queuePendingTurn()
      } catch {
        self.fail("Could not save the Watch recording for delivery: \(error.localizedDescription)")
      }
    }
  }

  private func restorePendingTurn() {
    guard let pending = clips.loadPending(), clips.exists(pending.path) else {
      clips.savePending(nil)
      return
    }
    pendingTurn = pending
    core.pendingTurnID = pending.id
    core.hasPendingTransfer = true
    core.status.deliveryState = .failed
    core.status.errorKind = .delivery
    core.status.conversationState = .error
    core.status.errorMessage = "Your recording is safe on this Watch. Tap Retry send to deliver it."
  }

  // MARK: Delivering the clip

  // Swift: `[String: Any]` dictionaries are the messages WatchConnectivity understands.
  private func queuePendingTurn() {
    guard let pending = pendingTurn, clips.exists(pending.path) else {
      fail("The saved Watch recording could not be found.")
      return
    }
    core.status.deliveryState = .queued
    core.status.errorKind = nil
    core.localErrorMessage = nil
    core.hasPendingTransfer = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    sendPhoneCommand("watch-delivery-queued")
    let url = URL(fileURLWithPath: pending.path)
    // A retry keeps the first start: the person waited for all of it. It is saved with the clip, so
    // a relaunch keeps it too.
    if pendingTurn?.sentAt == nil {
      pendingTurn?.sentAt = timing.now()
      pendingTurn?.reachableAtSend = link.info.isReachable
      clips.savePending(pendingTurn)
    }
    link.transfer(
      url,
      metadata: [
        "kind": "voice-turn",
        "turnId": pending.id,
        "input": pending.input,
        "durationMs": pending.durationMs,
        "filename": url.lastPathComponent,
      ])
    let active = link.hasOutstandingTransfer(turnId: pending.id)
    core.status.deliveryState = active ? .transferring : .queued
    sendPhoneCommand(active ? "watch-delivery-transferring" : "watch-delivery-queued")
    log("queued voice turn \(url.lastPathComponent)")
  }

  private func retryPendingTurn() {
    guard pendingTurn != nil else {
      fail("The saved recording is no longer available. Record a new turn.")
      return
    }
    haptics.play(.click)
    sendPhoneCommand("watch-delivery-retry")
    queuePendingTurn()
  }

  private func cancelPendingTransfer() {
    guard let pending = pendingTurn else { return }
    link.cancelTransfers(turnId: pending.id)
    clips.remove(pending.path)
    pendingTurn = nil
    clips.savePending(nil)
    core.status.deliveryState = .none
    core.hasPendingTransfer = false
  }

  private func markDeliveryFailed(_ message: String) {
    core.status.deliveryState = .failed
    core.status.errorKind = .delivery
    core.localErrorMessage = message
    core.hasPendingTransfer = true
    core.updateLocal(state: .error, phase: .idle, error: message)
    haptics.play(.failure)
    sendPhoneCommand("watch-delivery-failed")
    log("delivery error: \(message)")
  }

  /// Forgets the saved clip once the phone has it. False if the note names a clip this Watch does not hold.
  private func acceptDelivery(_ turnId: String) -> Bool {
    guard pendingTurn?.id == turnId else { return false }
    if let pending = pendingTurn { clips.remove(pending.path) }
    pendingTurn = nil
    clips.savePending(nil)
    return true
  }

  private func recordDelivery(of sent: PendingWatchTurn) {
    guard let sentAt = sent.sentAt else { return }
    telemetry.record(
      .clipDelivered(ms: timing.now() - sentAt, reachableAtSend: sent.reachableAtSend ?? false))
  }

  // MARK: Commands to the phone

  private func isConversationCommand(_ command: String) -> Bool {
    command == "new-conversation" || command == "switch-conversation"
  }

  // Swift: `if message["turnId"] == nil, let pendingTurn { ... }` mixes a check with an unwrap
  // (`let pendingTurn` is shorthand for `let pendingTurn = pendingTurn`). The `switch result` at the
  // end handles each `WatchSendResult` case.
  private func sendPhoneCommand(_ command: String, metadata: [String: Any] = [:]) {
    guard link.info.isActivated else {
      core.status.phoneLinkState = .connecting
      if command == "stop-phone-recording" {
        showPhoneCommandFailure("iPhone isn’t connected")
      } else if isConversationCommand(command) {
        failConversationChange("Couldn’t reach iPhone")
      }
      return
    }
    var message = metadata
    if message["turnId"] == nil, let pendingTurn { message["turnId"] = pendingTurn.id }
    message["command"] = command
    Task { [weak self] in
      guard let self else { return }
      let result = await self.link.send(message)
      self.log("command \(command): \(result)")
      switch result {
      case .accepted:
        self.refreshLinkState()
      case .rejected:
        if self.isConversationCommand(command) {
          self.failConversationChange("iPhone didn’t accept that")
        } else if command == "stop-phone-recording" {
          self.core.status.phoneLinkState = .failed
          self.showPhoneCommandFailure("Stop didn’t send · tap to retry")
        } else {
          self.refreshLinkState()
        }
      case .failed:
        if command == "stop-phone-recording" {
          self.core.status.phoneLinkState = .failed
          self.showPhoneCommandFailure("Stop didn’t send · tap to retry")
        } else if self.isConversationCommand(command) {
          self.failConversationChange("Couldn’t reach iPhone")
        } else {
          self.refreshLinkState()
        }
      }
    }
  }

  // MARK: Conversations

  public func startNewConversation() {
    requestConversationChange(isNew: true, command: "new-conversation", metadata: [:])
  }

  public func switchConversation(to id: String) {
    guard id != status.activeConversation?.id else { return }
    requestConversationChange(
      isNew: false, command: "switch-conversation", metadata: ["conversationId": id])
  }

  // Swift: `try? await Task.sleep(nanoseconds:)` is `await new Promise(r => setTimeout(r, ms))`
  // whose error (cancellation) is ignored.
  private func requestConversationChange(isNew: Bool, command: String, metadata: [String: Any]) {
    guard core.canSwitchConversation else { return }
    haptics.play(.click)
    let request = PendingConversationChange(previousID: status.activeConversation?.id, isNew: isNew)
    core.pendingConversationChange = request
    sendPhoneCommand(command, metadata: metadata)
    // If the phone never answers, say so instead of leaving the tap unexplained.
    let wait = timing.conversationChangeTimeout
    Task { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000))
      guard let self, self.core.pendingConversationChange == request else { return }
      self.failConversationChange("iPhone didn’t respond")
    }
  }

  private func failConversationChange(_ message: String) {
    guard core.pendingConversationChange != nil else { return }
    core.pendingConversationChange = nil
    haptics.play(.failure)
    showNotice(message)
  }

  private func showNotice(_ message: String) {
    notice = message
    let shown = timing.noticeShown
    Task { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(shown * 1_000_000_000))
      if self?.notice == message { self?.notice = nil }
    }
  }

  // MARK: Failures

  private func showPhoneCommandFailure(_ message: String) {
    shouldRetryPhoneStopCommand = true
    core.localErrorMessage = message
    core.status.errorKind = .phoneCommand
    core.updateLocal(state: .error, phase: .idle, error: message)
    haptics.play(.failure)
  }

  private func fail(_ message: String) {
    core.isPreparingToListen = false
    let abandoned = recording
    recording = nil
    if let abandoned {
      Task { [recorder] in await recorder.discard(abandoned) }
    }
    core.localErrorMessage = message
    core.status.errorKind = .microphone
    core.updateLocal(state: .error, phase: .idle, error: message)
    haptics.play(.failure)
    sendPhoneCommand("watch-recording-failed")
    log("error: \(message)")
  }

  /// A background-timeout error remains in WatchConnectivity's last application context. Remember
  /// when the person chooses to recover, so a cold relaunch does not replay that already-answered
  /// error as its first screen.
  private func dismissCurrentProcessingError() {
    guard status.errorKind == .processing else { return }
    let revision = status.revision ?? core.lastPhoneStatusRevision
    guard revision > 0, revision > clips.dismissedErrorRevision else { return }
    clips.dismissedErrorRevision = revision
    log("acknowledged processing error at status revision \(revisionLabel(revision))")
  }

  // MARK: Snapshots and the link

  /// Folds a phone snapshot into the Watch's state (`WatchCore` decides how) and carries out what it asks.
  /// `answeredByPhone` is true for the reply to the Watch's own question, which is current however old
  /// its stamp is: an idle phone that has not changed still says so.
  private func apply(_ incoming: WatchStatus, answeredByPhone: Bool = false) {
    let before = core.conversationChange
    perform(core.apply(incoming, dismissedErrorRevision: clips.dismissedErrorRevision))
    showConversationChange(since: before)
    if answeredByPhone {
      confirmLaunchCheck(.answered)
    } else if isCurrent(incoming) {
      confirmLaunchCheck(.freshSnapshot)
    }
  }

  private func perform(_ effects: [WatchEffect]) {
    for effect in effects {
      switch effect {
      case .haptic(let haptic): haptics.play(haptic)
      case .log(let line): log(line)
      case .telemetry(.link(let event, let source, let phase)):
        telemetry.record(.link(event, source: source, phase: phase))
      }
    }
  }

  /// A confirmation the phone just sent stays up for a moment.
  private func showConversationChange(since before: ConversationChange?) {
    guard let change = core.conversationChange, change != before else { return }
    let shown = timing.conversationChangeShown
    Task.detached { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(shown * 1_000_000_000))
      await MainActor.run {
        if self?.core.conversationChange == change { self?.core.conversationChange = nil }
      }
    }
  }

  private func refreshLinkState() {
    let info = link.info
    if !info.isActivated {
      core.status.phoneLinkState = .connecting
    } else if !info.isCompanionInstalled {
      core.status.phoneLinkState = .unavailable
    } else {
      core.status.phoneLinkState = info.isReachable ? .connected : .waiting
    }
  }

  // Swift: the Watch event dispatcher, same pattern as `ConversationModel.handle`. Each
  // `case .name(let x)` binds the payload.
  private func handle(_ event: WatchLinkEvent) {
    switch event {
    case .activated(let failed):
      if let latest = link.latestStatus { apply(latest) }
      if failed {
        core.status.phoneLinkState = .failed
      } else {
        refreshLinkState()
        // The app asks as it comes forward, which can be before the session is up.
        refreshFromPhone()
      }
    case .reachabilityChanged:
      refreshLinkState()
      telemetry.record(
        .link(link.info.isReachable ? .reachable : .unreachable, source: .watch, phase: nil))
      if link.info.isActivated, link.info.isReachable { refreshFromPhone() }
    case .status(let incoming):
      apply(incoming)
    case .retryDelivery:
      retryPendingTurn()
    case .clipNote(let command, let turnId):
      if command == "watch-recording-received" {
        let sent = pendingTurn
        let matched = acceptDelivery(turnId)
        if matched, let sent { recordDelivery(of: sent) }
        perform(
          core.clipDelivered(
            ofPendingClip: matched, dismissedErrorRevision: clips.dismissedErrorRevision))
      } else if command == "watch-recording-rejected" {
        markDeliveryFailed("iPhone couldn’t save it · tap to retry")
      }
    case .transferFinished(let turnId, let failed):
      guard pendingTurn?.id == turnId, turnId != nil else { return }
      if failed {
        telemetry.record(.link(.clipTransferFailed, source: .watch, phase: nil))
        markDeliveryFailed("Saved here · tap to retry")
      } else {
        // The transfer finishing only means the transport is done; keep the saved copy until the
        // phone confirms it copied the clip.
        core.status.deliveryState = .transferring
      }
    }
  }
}

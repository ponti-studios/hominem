import Combine
import Foundation
import VoiceTelemetry
import WatchDecision
import WatchLinkModel

@MainActor
public final class WatchModel: ObservableObject {
  @Published public private(set) var core = WatchCore()
  @Published public private(set) var notice: String?

  private let link: WatchLink
  private let recorder: WatchRecorder
  private let clips: WatchClips
  private let haptics: WatchHaptics
  private let timing: WatchTiming
  private let log: @Sendable (String) -> Void
  private let telemetry: Telemetry

  private var recording: WatchMicRecording? {
    didSet { core.isRecording = recording != nil }
  }
  private var pendingTurn: PendingWatchTurn? {
    didSet { core.hasPendingTurn = pendingTurn != nil }
  }
  private var shouldRetryPhoneStopCommand = false
  private var listener: Task<Void, Never>?
  private var checkStarted: Date?

  public init(
    link: WatchLink,
    recorder: WatchRecorder,
    clips: WatchClips,
    haptics: WatchHaptics,
    timing: WatchTiming = WatchTiming(),
    log: @escaping @Sendable (String) -> Void = { NSLog("Omiro Watch %@", $0) },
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

  private func isCurrent(_ status: WatchStatus) -> Bool {
    guard let revision = status.revision else { return false }
    return timing.now() - revision < timing.currentWithin * 1000
  }

  public func showDemo(_ status: WatchStatus) {
    core.launchCheck = .confirmed
    core.status = status
  }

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
  public var isRecording: Bool { core.isRecording }
  public var title: String { core.title }
  public var errorLine: String { core.errorLine }
  public var actionTitle: String { core.actionTitle }
  public var actionSymbol: String { core.actionSymbol }

  public func tap() {
    log("action tapped in \(state.rawValue) (local recorder: \(recording == nil ? "no" : "yes"))")
    switch state {
    case .listening:
      if recording != nil {
        finishRecording()
      } else {
        haptics.play(.stop)
        core.updateLocal(state: .thinking, phase: .stopping, error: nil)
        sendPhoneCommand(.stopPhoneRecording)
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
        sendPhoneCommand(.stopPhoneRecording)
      } else {
        beginRecording(interrupting: false)
      }
    }
  }

  public func cancelRecording() {
    guard let current = recording else { return }
    recording = nil
    haptics.play(.click)
    core.updateLocal(state: .idle, phase: .idle, error: nil)
    sendPhoneCommand(.watchRecordingCancelled)
    Task { [recorder] in await recorder.discard(current) }
    log("cancelled the recording")
  }

  public func togglePause() {
    guard state == .speaking else { return }
    haptics.play(.click)
    core.status.playbackPaused.toggle()
    sendPhoneCommand(.togglePause)
  }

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
        guard self.core.isChecking, let delay = retries.popFirst() else { return }
        try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
        guard self.core.isChecking, self.link.info.isReachable else { return }
      }
    }
  }

  private func beginRecording(interrupting: Bool) {
    guard !core.isPreparingToListen else { return }
    core.launchCheck = .confirmed
    shouldRetryPhoneStopCommand = false
    core.deferredPhoneStatus = nil
    core.isPreparingToListen = true
    core.localErrorMessage = nil
    core.status.deliveryState = .none
    core.status.errorKind = nil
    haptics.play(.click)

    if interrupting {
      var metadata: [String: Any] = [:]
      if let id = core.pendingTurnID {
        metadata[WatchWire.Key.cancelTurnId] = id
        core.pendingTurnID = nil
      }
      cancelPendingTransfer()
      sendPhoneCommand(.interruptAndRecord, metadata: metadata)
    }
    Task { [weak self] in
      guard let self else { return }
      guard await self.recorder.requestPermission() else {
        self.core.isPreparingToListen = false
        self.fail(
          "Microphone access is off. Enable it for Omiro in Watch Settings, then try again.")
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
        self.sendPhoneCommand(.watchRecordingStarted)
      } catch {
        self.core.isPreparingToListen = false
        self.fail("Could not start the Watch microphone: \(error.localizedDescription)")
      }
    }
  }

  private func finishRecording() {
    guard let current = recording else { return }
    recording = nil
    core.pendingTurnID = current.identifier
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    core.hasPendingTransfer = true
    haptics.play(.stop)
    sendPhoneCommand(.recordingSubmitted, metadata: [WatchWire.Key.turnId: current.identifier])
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
    sendPhoneCommand(.watchDeliveryQueued)
    let url = URL(fileURLWithPath: pending.path)
    if pendingTurn?.sentAt == nil {
      pendingTurn?.sentAt = timing.now()
      pendingTurn?.reachableAtSend = link.info.isReachable
      clips.savePending(pendingTurn)
    }
    link.transfer(
      url,
      metadata: [
        WatchWire.Key.kind: WatchWire.voiceTurnKind,
        WatchWire.Key.turnId: pending.id,
        WatchWire.Key.input: pending.input,
        WatchWire.Key.durationMs: pending.durationMs,
        WatchWire.Key.filename: url.lastPathComponent,
      ])
    let active = link.hasOutstandingTransfer(turnId: pending.id)
    core.status.deliveryState = active ? .transferring : .queued
    sendPhoneCommand(active ? .watchDeliveryTransferring : .watchDeliveryQueued)
    log("queued voice turn \(url.lastPathComponent)")
  }

  private func retryPendingTurn() {
    guard pendingTurn != nil else {
      fail("The saved recording is no longer available. Record a new turn.")
      return
    }
    haptics.play(.click)
    sendPhoneCommand(.watchDeliveryRetry)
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
    sendPhoneCommand(.watchDeliveryFailed)
    log("delivery error: \(message)")
  }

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

  private func sendPhoneCommand(_ command: WatchWire.Command, metadata: [String: Any] = [:]) {
    guard link.info.isActivated else {
      core.status.phoneLinkState = .connecting
      if command == .stopPhoneRecording {
        showPhoneCommandFailure("iPhone isn’t connected")
      } else if command.isConversationChange {
        failConversationChange("Couldn’t reach iPhone")
      }
      return
    }
    var message = metadata
    if message[WatchWire.Key.turnId] == nil, let pendingTurn { message[WatchWire.Key.turnId] = pendingTurn.id }
    message[WatchWire.Key.command] = command.rawValue
    Task { [weak self] in
      guard let self else { return }
      let result = await self.link.send(message)
      self.log("command \(command.rawValue): \(result)")
      switch result {
      case .accepted:
        self.refreshLinkState()
      case .rejected:
        if command.isConversationChange {
          self.failConversationChange("iPhone didn’t accept that")
        } else if command == .stopPhoneRecording {
          self.core.status.phoneLinkState = .failed
          self.showPhoneCommandFailure("Stop didn’t send · tap to retry")
        } else {
          self.refreshLinkState()
        }
      case .failed:
        if command == .stopPhoneRecording {
          self.core.status.phoneLinkState = .failed
          self.showPhoneCommandFailure("Stop didn’t send · tap to retry")
        } else if command.isConversationChange {
          self.failConversationChange("Couldn’t reach iPhone")
        } else {
          self.refreshLinkState()
        }
      }
    }
  }

  public func startNewConversation() {
    requestConversationChange(isNew: true, command: .newConversation, metadata: [:])
  }

  public func switchConversation(to id: String) {
    guard id != status.activeConversation?.id else { return }
    requestConversationChange(
      isNew: false, command: .switchConversation, metadata: [WatchWire.Key.conversationId: id])
  }

  private func requestConversationChange(isNew: Bool, command: WatchWire.Command, metadata: [String: Any]) {
    guard core.canSwitchConversation else { return }
    haptics.play(.click)
    let request = PendingConversationChange(previousID: status.activeConversation?.id, isNew: isNew)
    core.pendingConversationChange = request
    sendPhoneCommand(command, metadata: metadata)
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
    sendPhoneCommand(.watchRecordingFailed)
    log("error: \(message)")
  }

  private func dismissCurrentProcessingError() {
    guard status.errorKind == .processing else { return }
    let revision = status.revision ?? core.lastPhoneStatusRevision
    guard revision > 0, revision > clips.dismissedErrorRevision else { return }
    clips.dismissedErrorRevision = revision
    log("acknowledged processing error at status revision \(revisionLabel(revision))")
  }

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

  private func handle(_ event: WatchLinkEvent) {
    switch event {
    case .activated(let failed):
      if let latest = link.latestStatus { apply(latest) }
      if failed {
        core.status.phoneLinkState = .failed
      } else {
        refreshLinkState()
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
      if command == WatchWire.Command.watchRecordingReceived.rawValue {
        let sent = pendingTurn
        let matched = acceptDelivery(turnId)
        if matched, let sent { recordDelivery(of: sent) }
        perform(
          core.clipDelivered(
            ofPendingClip: matched, dismissedErrorRevision: clips.dismissedErrorRevision))
      } else if command == WatchWire.Command.watchRecordingRejected.rawValue {
        markDeliveryFailed("iPhone couldn’t save it · tap to retry")
      }
    case .transferFinished(let turnId, let failed):
      guard pendingTurn?.id == turnId, turnId != nil else { return }
      if failed {
        telemetry.record(.link(.clipTransferFailed, source: .watch, phase: nil))
        markDeliveryFailed("Saved here · tap to retry")
      } else {
        core.status.deliveryState = .transferring
      }
    }
  }
}

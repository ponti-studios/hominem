import WatchLinkModel
import WatchDecision
import Foundation
import Testing


struct WatchCoreTests {
  private func snapshot(
    _ state: ConversationState,
    _ phase: ProcessingPhase = .idle,
    error: WatchErrorKind? = nil,
    revision: Double? = nil,
    link: PhoneLinkState = .connected,
    delivery: DeliveryState = .none,
    conversation: WatchConversation? = nil
  ) -> WatchStatus {
    WatchStatus(
      conversationState: state, processingPhase: phase, phoneLinkState: link, errorMessage: nil,
      deliveryState: delivery, errorKind: error, revision: revision,
      activeConversation: conversation)
  }

  @Test func aNewerSnapshotIsShownAndAnOlderOneIsIgnored() {
    var core = WatchCore()
    _ = core.apply(snapshot(.thinking, .responding, revision: 5), dismissedErrorRevision: 0)
    #expect(core.state == .thinking)
    _ = core.apply(snapshot(.idle, revision: 4), dismissedErrorRevision: 0)
    #expect(core.state == .thinking)
    #expect(core.title == "Generating")
  }

  @Test func makingTheVoiceIsTitledVoicing() {
    var core = WatchCore()
    _ = core.apply(snapshot(.thinking, .synthesizing, revision: 1), dismissedErrorRevision: 0)
    #expect(core.title == "Voicing")
  }

  @Test func aPausedReplyIsTitledPaused() {
    var core = WatchCore()
    var paused = snapshot(.speaking, .playing, revision: 1)
    paused.playbackPaused = true
    _ = core.apply(paused, dismissedErrorRevision: 0)
    #expect(core.title == "Paused")
    var playing = snapshot(.speaking, .playing, revision: 2)
    playing.playbackPaused = false
    _ = core.apply(playing, dismissedErrorRevision: 0)
    #expect(core.title == "Speaking")
  }

  @Test func playingMeansSpeakingEvenIfTheStateArrivedAsThinking() {
    var core = WatchCore()
    _ = core.apply(snapshot(.thinking, .playing, revision: 1), dismissedErrorRevision: 0)
    #expect(core.state == .speaking)
  }

  @Test func aChangeOfStatePlaysItsHapticAndNoChangePlaysNone() {
    var core = WatchCore()
    let first = core.apply(snapshot(.listening, revision: 1), dismissedErrorRevision: 0)
    #expect(first.contains(.haptic(.start)))
    let again = core.apply(snapshot(.listening, revision: 2), dismissedErrorRevision: 0)
    #expect(!again.contains { if case .haptic = $0 { true } else { false } })
    let failed = core.apply(snapshot(.error, revision: 3), dismissedErrorRevision: 0)
    #expect(failed.contains(.haptic(.failure)))
  }

  @Test func theWatchsOwnStartupIsNotOverwrittenByThePhone() {
    var core = WatchCore()
    core.isPreparingToListen = true
    core.updateLocal(state: .idle, phase: .idle, error: nil)
    _ = core.apply(
      snapshot(.thinking, .stopping, revision: 1, link: .waiting), dismissedErrorRevision: 0)
    #expect(core.state == .idle)
    #expect(core.linkState == .waiting)
    #expect(core.title.isEmpty, "no word while the microphone opens; the sphere says it")
  }

  @Test func anIdleSnapshotDoesNotEndARecordingInProgress() {
    var core = WatchCore()
    core.isRecording = true
    core.updateLocal(state: .listening, phase: .idle, error: nil)
    _ = core.apply(snapshot(.idle, revision: 1), dismissedErrorRevision: 0)
    #expect(core.state == .listening)
  }

  /// The phone finishes before the Watch hears its clip arrived: hold the final idle, then show it.
  @Test func anIdleThatArrivesBeforeTheDeliveryNoteIsHeldThenShown() {
    var core = WatchCore()
    core.hasPendingTransfer = true
    core.hasPendingTurn = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    _ = core.apply(snapshot(.idle, revision: 9), dismissedErrorRevision: 0)
    #expect(core.state == .thinking)
    #expect(core.deferredPhoneStatus?.revision == 9)

    _ = core.clipDelivered(ofPendingClip: true, dismissedErrorRevision: 0)
    #expect(core.state == .idle)
    #expect(core.deferredPhoneStatus == nil)
    #expect(!core.hasPendingTurn)
  }

  @Test func aDeliveryNoteDoesNotInventAPhase() {
    var core = WatchCore()
    core.hasPendingTurn = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    _ = core.clipDelivered(ofPendingClip: true, dismissedErrorRevision: 0)
    #expect(core.status.deliveryState == .received)
    // Only the phone says when transcription starts; until it does the Watch still says Sending.
    #expect(core.status.processingPhase == .stopping)
  }

  @Test func aLateSendingSnapshotDoesNotTakeBackADeliveryNote() {
    var core = WatchCore()
    core.hasPendingTurn = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    _ = core.clipDelivered(ofPendingClip: true, dismissedErrorRevision: 0)
    // A snapshot from before the acknowledgement arrives after it.
    _ = core.apply(
      snapshot(.thinking, .stopping, revision: 3, delivery: .transferring),
      dismissedErrorRevision: 0)
    #expect(core.status.deliveryState == .received)
    // The phone moving on shows its own state.
    _ = core.apply(snapshot(.thinking, .transcribing, revision: 4), dismissedErrorRevision: 0)
    #expect(core.status.processingPhase == .transcribing)
    #expect(core.status.deliveryState == .none)
  }

  /// A note about some other clip leaves things as they are; the held snapshot waits for the right one.
  @Test func aNoteAboutAClipTheWatchDoesNotHoldChangesNothing() {
    var core = WatchCore()
    core.hasPendingTransfer = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    _ = core.apply(snapshot(.idle, revision: 3), dismissedErrorRevision: 0)
    _ = core.clipDelivered(ofPendingClip: false, dismissedErrorRevision: 0)
    #expect(core.status.deliveryState == .none)
    #expect(core.state == .thinking)
    #expect(core.deferredPhoneStatus?.revision == 3)
    #expect(core.hasPendingTransfer)
  }

  @Test func aDeliveryFailureFromThePhoneDoesNotReplaceTheSavedClipsScreen() {
    var core = WatchCore()
    core.hasPendingTurn = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    _ = core.apply(snapshot(.error, error: .delivery, revision: 2), dismissedErrorRevision: 0)
    #expect(core.state == .thinking)
  }

  @Test func aProcessingErrorTheWatchAlreadyAnsweredDoesNotComeBack() {
    var core = WatchCore()
    let replay = core.apply(
      snapshot(.error, error: .processing, revision: 7), dismissedErrorRevision: 7)
    #expect(core.state == .idle)
    // A log line, and the telemetry that says it was ignored.
    #expect(replay.count == 2)
    _ = core.apply(snapshot(.error, error: .processing, revision: 8), dismissedErrorRevision: 7)
    #expect(core.state == .error)
  }

  @Test func theLinkStaysFailedUntilTheWatchHearsOtherwiseButOnlyWhileFailed() {
    var core = WatchCore()
    core.status.phoneLinkState = .failed
    _ = core.apply(snapshot(.idle, revision: 1, link: .connected), dismissedErrorRevision: 0)
    #expect(core.linkState == .failed)
    core.status.phoneLinkState = .waiting
    _ = core.apply(snapshot(.idle, revision: 2, link: .connected), dismissedErrorRevision: 0)
    #expect(core.linkState == .connected)
  }

  @Test func aSwitchIsConfirmedWhenThePhoneNamesAnotherConversation() {
    var core = WatchCore()
    let first = WatchConversation(id: "a", title: "First")
    let second = WatchConversation(id: "b", title: "Second")
    _ = core.apply(snapshot(.idle, revision: 1, conversation: first), dismissedErrorRevision: 0)
    core.pendingConversationChange = PendingConversationChange(previousID: "a", isNew: false)

    let same = core.apply(
      snapshot(.idle, revision: 2, conversation: first), dismissedErrorRevision: 0)
    #expect(core.conversationChange == nil)
    #expect(!same.contains(.haptic(.success)))

    let moved = core.apply(
      snapshot(.idle, revision: 3, conversation: second), dismissedErrorRevision: 0)
    #expect(core.conversationChange == ConversationChange(title: "Second", isNew: false))
    #expect(moved.contains(.haptic(.success)))
    #expect(core.pendingConversationChange == nil)
  }

  @Test func conversationsAreKeptCurrentEvenWhileASnapshotIsHeldBack() {
    var core = WatchCore()
    core.isPreparingToListen = true
    let conversation = WatchConversation(id: "c", title: "Kept")
    _ = core.apply(
      snapshot(.thinking, revision: 1, conversation: conversation), dismissedErrorRevision: 0)
    #expect(core.status.activeConversation == conversation)
  }

  @Test func conversationsCanBeSwitchedOnlyBetweenTurns() {
    var core = WatchCore()
    #expect(!core.canSwitchConversation)
    _ = core.apply(
      snapshot(.idle, revision: 1, conversation: WatchConversation(id: "a", title: "A")),
      dismissedErrorRevision: 0)
    #expect(core.canSwitchConversation)
    core.isPreparingToListen = true
    #expect(!core.canSwitchConversation)
    core.isPreparingToListen = false
    _ = core.apply(snapshot(.speaking, .playing, revision: 2), dismissedErrorRevision: 0)
    #expect(!core.canSwitchConversation)
  }

  @Test func theScreenWordsFollowTheState() {
    var core = WatchCore()
    #expect(core.title == "Ready")
    #expect(core.actionTitle == "Start talking")
    core.status.queuedTurns = 2
    #expect(core.title == "Saved")
    #expect(core.waitsForService)
    core.updateLocal(state: .listening, phase: .idle, error: nil)
    #expect(core.actionSymbol == "stop.fill")
    core.status.errorKind = .delivery
    core.updateLocal(state: .error, phase: .idle, error: nil)
    #expect(core.title == "Not sent")
    #expect(core.actionTitle == "Try again")
    core.hasPendingTurn = true
    #expect(core.actionTitle == "Retry send")
  }

  /// Phone revisions are epoch milliseconds, far past a 32-bit `Int` (the Watch's).
  @Test func aRevisionInMillisecondsIsLoggedWithoutNarrowingIt() {
    #expect(revisionLabel(1_790_000_000_000) == "1790000000000")
    var core = WatchCore()
    let effects = core.apply(
      snapshot(.idle, revision: 1_790_000_000_000), dismissedErrorRevision: 0)
    #expect(effects.contains(.log("applied status revision 1790000000000: IDLE/idle")))
    let stale = core.apply(snapshot(.idle, revision: 1_789_999_999_999), dismissedErrorRevision: 0)
    #expect(
      stale.contains(.log("ignored stale status revision 1789999999999 (latest 1790000000000)")))
  }
}

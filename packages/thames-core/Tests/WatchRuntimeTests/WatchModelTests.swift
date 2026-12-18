import WatchDecision
import WatchLinkModel
import Foundation
import Testing


@MainActor
struct WatchModelTests {
  /// Taps once to start and waits until the Watch is listening.
  private func startListening(_ rig: WatchRig) async {
    rig.start()
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .listening })
  }

  // MARK: Recording

  @Test func aTapFromIdleOpensTheMicrophoneAndTellsThePhone() async {
    let rig = WatchRig()
    await startListening(rig)
    #expect(rig.model.title == "Listening")
    #expect(await rig.until { rig.link.commands.contains("watch-recording-started") })
    #expect(rig.haptics.played.prefix(2) == [.click, .start])
  }

  @Test func aSecondTapSavesTheClipAndSendsItToThePhone() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 1 })

    let transfer = rig.link.transfers[0]
    #expect(transfer.metadata["kind"] as? String == "voice-turn")
    #expect(transfer.metadata["turnId"] as? String == "T1")
    #expect(transfer.metadata["durationMs"] as? Int == 2_300)
    #expect(transfer.url.path == "/durable/T1.m4a")
    #expect(rig.clips.saved?.id == "T1")
    #expect(rig.model.status.deliveryState == .transferring)
    #expect(rig.model.canRetryDelivery)

    let submitted = rig.link.sent.first { $0["command"] as? String == "recording-submitted" }
    #expect(submitted?["turnId"] as? String == "T1")
    #expect(await rig.until { rig.link.commands.contains("watch-delivery-transferring") })
  }

  @Test func aStartRequestWhileListeningDoesNotEndTheRecording() async {
    let rig = WatchRig()
    await startListening(rig)
    // The Action button and Siri ask to start talking. While a recording is running that must not
    // behave like the orb's second tap, which stops and sends it.
    rig.model.requestRecording()
    try? await Task.sleep(nanoseconds: 100_000_000)
    #expect(rig.model.state == .listening)
    #expect(rig.model.isRecording)
    #expect(rig.link.transfers.isEmpty)
    #expect(rig.clips.saved == nil)
  }

  @Test func askingToStartFromIdleStartsListening() async {
    let rig = WatchRig()
    rig.start()
    rig.model.requestRecording()
    #expect(await rig.until { rig.model.state == .listening })
  }

  @Test func cancellingARecordingDeletesTheClipAndSendsNothing() async {
    let rig = WatchRig()
    await startListening(rig)
    #expect(rig.model.isRecording)
    rig.model.cancelRecording()
    #expect(!rig.model.isRecording)
    #expect(rig.model.state == .idle)
    #expect(await rig.until { rig.recorder.discarded == ["T1"] })
    #expect(await rig.until { rig.link.commands.contains("watch-recording-cancelled") })
    #expect(rig.link.transfers.isEmpty)
    #expect(rig.clips.saved == nil)
    // Without a recording there is nothing to cancel.
    rig.model.cancelRecording()
    #expect(rig.recorder.discarded == ["T1"])
  }

  @Test func thePhoneConfirmingTheClipLetsTheWatchForgetIt() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(
      await rig.until { rig.clips.saved != nil && rig.model.status.deliveryState == .transferring })

    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T1"))
    #expect(await rig.until { rig.clips.saved == nil })
    #expect(!rig.clips.paths.contains("/durable/T1.m4a"))
    #expect(!rig.model.canRetryDelivery)
    #expect(rig.model.status.processingPhase == .stopping)
  }

  @Test func thePhoneFinishingBeforeItsNoteArrivesStillEndsOnIdle() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })
    rig.phone(.idle, revision: 10)
    try? await Task.sleep(nanoseconds: 30_000_000)
    #expect(rig.model.state == .thinking)

    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T1"))
    #expect(await rig.until { rig.model.state == .idle })
  }

  @Test func aFailedTransferKeepsTheClipAndCanBeRetried() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })

    rig.link.emit(.transferFinished(turnId: "T1", failed: true))
    #expect(await rig.until { rig.model.state == .error })
    #expect(rig.model.title == "Not sent")
    #expect(rig.model.core.localErrorMessage == "Saved here · tap to retry")
    #expect(rig.clips.saved != nil)
    #expect(await rig.until { rig.link.commands.contains("watch-delivery-failed") })
    #expect(rig.model.actionTitle == "Retry send")

    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 2 })
    #expect(await rig.until { rig.link.commands.contains("watch-delivery-retry") })
    #expect(rig.link.transfers[1].metadata["turnId"] as? String == "T1")
  }

  @Test func thePhoneRejectingTheClipIsAFailedDelivery() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })
    rig.link.emit(.clipNote(command: "watch-recording-rejected", turnId: "T1"))
    #expect(await rig.until { rig.model.state == .error })
    #expect(rig.model.core.localErrorMessage == "iPhone couldn’t save it · tap to retry")
  }

  @Test func theTransferFinishingFineJustKeepsWaitingForThePhoneToConfirm() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })
    rig.link.emit(.transferFinished(turnId: "T1", failed: false))
    try? await Task.sleep(nanoseconds: 30_000_000)
    #expect(rig.model.status.deliveryState == .transferring)
    #expect(rig.clips.saved != nil)
  }

  @Test func aTransferEndingForAnotherClipChangesNothing() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })
    rig.link.emit(.transferFinished(turnId: "OTHER", failed: true))
    try? await Task.sleep(nanoseconds: 30_000_000)
    #expect(rig.model.state == .thinking)
  }

  @Test func withoutMicrophonePermissionTheWatchSaysSoAndTellsThePhone() async {
    let rig = WatchRig()
    rig.recorder.permission = false
    rig.start()
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .error })
    #expect(rig.model.errorLine.hasPrefix("Microphone access is off."))
    #expect(!rig.model.isPreparingToListen)
    #expect(await rig.until { rig.link.commands.contains("watch-recording-failed") })
  }

  @Test func aMicrophoneThatWillNotStartIsAnError() async {
    let rig = WatchRig()
    rig.recorder.startError = WatchBoom(message: "The Watch recorder refused to start.")
    rig.start()
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .error })
    #expect(
      rig.model.errorLine
        == "Could not start the Watch microphone: The Watch recorder refused to start.")
    #expect(rig.model.status.errorKind == .microphone)
  }

  @Test func aClipThatCannotBeSavedIsAnErrorAndIsNotSent() async {
    let rig = WatchRig()
    rig.clips.makeDurableError = WatchBoom(message: "disk full")
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .error })
    #expect(rig.model.errorLine == "Could not save the Watch recording for delivery: disk full")
    #expect(rig.link.transfers.isEmpty)
  }

  // MARK: Interrupting

  @Test func tappingWhileTheReplyPlaysInterruptsAndRecords() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.speaking, .playing, revision: 1)
    #expect(await rig.until { rig.model.state == .speaking })
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .listening })
    #expect(rig.link.commands.contains("interrupt-and-record"))
  }

  @Test func interruptingWhileAClipIsStillBeingDeliveredCancelsIt() async {
    let rig = WatchRig()
    await startListening(rig)
    rig.model.tap()
    #expect(await rig.until { rig.model.status.deliveryState == .transferring })
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .listening })
    #expect(rig.link.cancelled == ["T1"])
    #expect(rig.clips.saved == nil)
    let interrupt = rig.link.sent.first { $0["command"] as? String == "interrupt-and-record" }
    #expect(interrupt?["cancelTurnId"] as? String == "T1")
  }

  // MARK: Phone-microphone turns

  @Test func tappingWhilethePhoneListensStopsThePhonesRecording() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.listening, revision: 1)
    #expect(await rig.until { rig.model.state == .listening })
    rig.model.tap()
    #expect(rig.model.state == .thinking)
    #expect(rig.model.status.processingPhase == .stopping)
    #expect(await rig.until { rig.link.commands.contains("stop-phone-recording") })
  }

  @Test func aStopTheLinkCannotSendIsShownAndRetried() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.listening, revision: 1)
    #expect(await rig.until { rig.model.state == .listening })
    rig.link.info.isActivated = false
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .error })
    #expect(rig.model.errorLine == "iPhone isn’t connected")

    rig.link.info.isActivated = true
    rig.model.tap()
    #expect(rig.model.state == .thinking)
    #expect(await rig.until { rig.link.commands.contains("stop-phone-recording") })
  }

  @Test func aStopThePhoneRefusesMarksTheLinkFailed() async {
    let rig = WatchRig()
    rig.link.replies["stop-phone-recording"] = .rejected
    rig.start()
    rig.phone(.listening, revision: 1)
    #expect(await rig.until { rig.model.state == .listening })
    rig.model.tap()
    #expect(await rig.until { rig.model.errorLine == "Stop didn’t send · tap to retry" })
    #expect(rig.model.linkState == .failed)
  }

  @Test func pausingIsShownAtOnceAndSentToThePhone() async {
    let rig = WatchRig()
    rig.start()
    rig.model.togglePause()
    #expect(!rig.model.status.playbackPaused)
    rig.phone(.speaking, .playing, revision: 1)
    #expect(await rig.until { rig.model.state == .speaking })
    rig.model.togglePause()
    #expect(rig.model.status.playbackPaused)
    #expect(await rig.until { rig.link.commands.contains("toggle-pause") })
  }

  // MARK: Relaunching

  @Test func aClipSavedBeforeARelaunchComesBackReadyToRetry() async {
    let rig = WatchRig()
    rig.clips.seed(
      PendingWatchTurn(id: "OLD", path: "/durable/OLD.m4a", input: "mic", durationMs: 900))
    rig.start()
    #expect(rig.model.state == .error)
    #expect(rig.model.title == "Not sent")
    #expect(rig.model.canRetryDelivery)

    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 1 })
    #expect(rig.link.transfers[0].metadata["turnId"] as? String == "OLD")
  }

  @Test func aSavedClipWhoseFileIsGoneIsForgotten() async {
    let rig = WatchRig()
    rig.clips.seed(
      PendingWatchTurn(id: "OLD", path: "/durable/OLD.m4a", input: "mic", durationMs: 900))
    rig.clips.remove("/durable/OLD.m4a")
    rig.start()
    #expect(rig.model.state == .idle)
    #expect(rig.clips.saved == nil)
  }

  @Test func theThamesPhoneAskingForAResendSendsTheSavedClipAgain() async {
    let rig = WatchRig()
    rig.clips.seed(
      PendingWatchTurn(id: "OLD", path: "/durable/OLD.m4a", input: "mic", durationMs: 900))
    rig.start()
    rig.link.emit(.retryDelivery)
    #expect(await rig.until { rig.link.transfers.count == 1 })
  }

  @Test func answeringAProcessingErrorIsRememberedSoItDoesNotReturn() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.error, revision: 7, error: .processing)
    #expect(await rig.until { rig.model.state == .error })
    rig.model.tap()
    #expect(rig.clips.dismissedErrorRevision == 7)
    #expect(await rig.until { rig.model.state == .listening })
    // The phone replays the same durable error after a relaunch: it stays quiet.
    let again = WatchRig()
    again.clips.dismissedErrorRevision = 7
    again.start()
    again.phone(.error, revision: 7, error: .processing)
    try? await Task.sleep(nanoseconds: 30_000_000)
    #expect(again.model.state == .idle)
  }

  // MARK: The link

  @Test func theLinkStateFollowsActivationAndReachability() async {
    let rig = WatchRig()
    rig.link.info = WatchLinkInfo(isActivated: true, isReachable: false)
    rig.start()
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { rig.model.linkState == .waiting })

    rig.link.info.isReachable = true
    rig.link.statusReply = WatchStatus(
      conversationState: .idle, processingPhase: .idle, phoneLinkState: .connected,
      errorMessage: nil, revision: 3)
    rig.link.emit(.reachabilityChanged)
    #expect(await rig.until { rig.model.linkState == .connected })
    #expect(await rig.until { rig.link.statusRequests == 1 })
  }

  @Test func anActivationThatFailedIsAFailedLink() async {
    let rig = WatchRig()
    rig.start()
    rig.link.emit(.activated(failed: true))
    #expect(await rig.until { rig.model.linkState == .failed })
  }

  @Test func aCompanionThatIsNotInstalledIsUnavailable() async {
    let rig = WatchRig()
    rig.link.info = WatchLinkInfo(isCompanionInstalled: false)
    rig.start()
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { rig.model.linkState == .unavailable })
  }

  @Test func aLinkThatIsNotSupportedIsUnavailableAtOnce() {
    let rig = WatchRig()
    rig.link.info = WatchLinkInfo(isSupported: false)
    rig.start()
    #expect(rig.model.linkState == .unavailable)
  }

  @Test func lookingAtTheWatchAsksThePhoneForItsState() async {
    let rig = WatchRig()
    rig.link.latest = WatchStatus(
      conversationState: .thinking, processingPhase: .responding, phoneLinkState: .connected,
      errorMessage: nil, revision: 1)
    rig.link.statusReply = WatchStatus(
      conversationState: .speaking, processingPhase: .playing, phoneLinkState: .connected,
      errorMessage: nil, revision: 2)
    rig.start()
    rig.model.refreshFromPhone()
    #expect(await rig.until { rig.model.state == .speaking })
  }

  // MARK: Conversations

  private let first = WatchConversation(id: "a", title: "First")
  private let second = WatchConversation(id: "b", title: "Second")

  @Test func aNewConversationIsAskedOfThePhoneAndConfirmedByItsAnswer() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.idle, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.canSwitchConversation })
    rig.model.startNewConversation()
    #expect(await rig.until { rig.link.commands.contains("new-conversation") })

    rig.phone(.idle, revision: 2, conversation: second)
    #expect(
      await rig.until {
        rig.model.conversationChange == ConversationChange(title: "Second", isNew: true)
      })
    #expect(rig.haptics.played.contains(.success))
    // The confirmation goes away by itself.
    #expect(await rig.until { rig.model.conversationChange == nil })
  }

  @Test func switchingNamesTheConversationToSwitchTo() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.idle, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.canSwitchConversation })
    rig.model.switchConversation(to: "b")
    #expect(await rig.until { rig.link.commands.contains("switch-conversation") })
    let sent = rig.link.sent.first { $0["command"] as? String == "switch-conversation" }
    #expect(sent?["conversationId"] as? String == "b")
    // Asking for the one already open does nothing.
    rig.model.switchConversation(to: "a")
    #expect(rig.link.commands.filter { $0 == "switch-conversation" }.count == 1)
  }

  @Test func aPhoneThatNeverAnswersIsReportedAndForgotten() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.idle, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.canSwitchConversation })
    rig.model.startNewConversation()
    #expect(await rig.until { rig.model.notice == "iPhone didn’t respond" })
    #expect(await rig.until { rig.model.notice == nil })
  }

  @Test func aPhoneThatRefusesIsReported() async {
    let rig = WatchRig()
    rig.link.replies["new-conversation"] = .rejected
    rig.start()
    rig.phone(.idle, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.canSwitchConversation })
    rig.model.startNewConversation()
    #expect(await rig.until { rig.model.notice == "iPhone didn’t accept that" })
  }

  @Test func aSwitchOutOfReachIsReported() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.idle, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.canSwitchConversation })
    rig.link.info.isActivated = false
    rig.model.startNewConversation()
    #expect(await rig.until { rig.model.notice == "Couldn’t reach iPhone" })
  }

  @Test func conversationsDoNotChangeWhileAReplyIsBeingHeard() async {
    let rig = WatchRig()
    rig.start()
    rig.phone(.speaking, .playing, revision: 1, conversation: first)
    #expect(await rig.until { rig.model.state == .speaking })
    rig.model.startNewConversation()
    try? await Task.sleep(nanoseconds: 30_000_000)
    #expect(!rig.link.commands.contains("new-conversation"))
  }
}

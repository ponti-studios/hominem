import VoiceTelemetry
import WatchLinkModel
import Foundation
import Testing

import WatchPresentation

/// What the Watch shows while it checks its saved state against the phone, and how it ends.
@MainActor
struct WatchLaunchTests {
  /// The phone's clock in these tests: 10 minutes after the saved snapshot was made.
  private static let now = 1_000_000_000.0
  private static let savedAt = now - 10 * 60_000

  private func timing(giveUp: TimeInterval? = 5, retries: [TimeInterval] = [0.01, 0.01])
    -> WatchTiming
  {
    var timing = WatchTiming()
    timing.checkGiveUp = giveUp
    timing.pullRetryDelays = retries
    timing.now = { Self.now }
    return timing
  }

  private func snapshot(
    _ state: ConversationState = .idle, revision: Double, phase: ProcessingPhase = .idle
  ) -> WatchStatus {
    WatchStatus(
      conversationState: state, processingPhase: phase, phoneLinkState: .connected,
      errorMessage: nil, revision: revision)
  }

  /// A launch with the phone's last snapshot saved on the Watch.
  private func launch(
    saved: WatchStatus? = nil, reply: WatchStatus? = nil, giveUp: TimeInterval? = 5,
    retries: [TimeInterval] = [0.01, 0.01], telemetry: Telemetry = NoTelemetry()
  ) -> WatchRig {
    let rig = WatchRig(timing: timing(giveUp: giveUp, retries: retries), telemetry: telemetry)
    rig.link.latest = saved ?? snapshot(.speaking, revision: Self.savedAt, phase: .playing)
    rig.link.statusReply = reply
    rig.start()
    return rig
  }

  @Test func aLaunchShowsCheckingInsteadOfTheSavedState() {
    let rig = launch()
    #expect(rig.model.core.isChecking)
    #expect(rig.model.title == "Checking")
  }

  @Test func theSavedStateIsNotShownAsCurrentEvenOnceActivated() async {
    let rig = launch(reply: nil)
    rig.link.emit(.activated(failed: false))
    // The saved snapshot is applied underneath, but it is ten minutes old, so still only "Checking".
    #expect(await rig.until { rig.model.state == .speaking })
    #expect(rig.model.title == "Checking")
  }

  @Test func thePhoneAnsweringShowsItsRealStateEvenIfItHasNotChanged() async {
    // The phone has been idle for ten minutes: its answer carries the same old stamp.
    let rig = launch(
      saved: snapshot(.idle, revision: Self.savedAt),
      reply: snapshot(.idle, revision: Self.savedAt))
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { !rig.model.core.isChecking })
    #expect(rig.model.title == "Ready")
    #expect(rig.model.core.launchCheck == .confirmed)
  }

  @Test func aPhoneThatMovedOnNeverShowsTheOldSpeakingState() async {
    let rig = launch(reply: snapshot(.idle, revision: Self.now - 1_000))
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { !rig.model.core.isChecking })
    #expect(rig.model.state == .idle)
    #expect(rig.model.title == "Ready")
  }

  @Test func aSnapshotJustSentByThePhoneEndsTheCheck() async {
    let rig = launch()
    rig.phone(.idle, revision: Self.now - 2_000)
    #expect(await rig.until { !rig.model.core.isChecking })
    #expect(rig.model.title == "Ready")
  }

  @Test func anOldSnapshotDoesNotEndTheCheck() async {
    let rig = launch()
    rig.phone(.idle, revision: Self.savedAt + 1)
    #expect(await rig.until { rig.model.state == .idle })
    #expect(rig.model.core.isChecking)
  }

  @Test func aMissedAnswerIsAskedAgainSoonNotAtTheNextPoll() async {
    let rig = launch(reply: nil, retries: [0.15])
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { rig.link.statusRequests == 1 })
    rig.link.statusReply = snapshot(.idle, revision: Self.now - 500)
    #expect(await rig.until { !rig.model.core.isChecking }, "the retry should be answered")
    #expect(rig.link.statusRequests == 2)
  }

  @Test func noAnswerInTimeShowsTheLastStateWithItsAge() async {
    let rig = launch(giveUp: 0.1)
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { rig.model.core.launchCheck == .unconfirmed })
    #expect(!rig.model.core.isChecking)
    #expect(
      LastSeen.label(revision: rig.model.status.revision, now: Self.now) == "Last seen 10 min")
    // A late answer still corrects it.
    rig.phone(.idle, revision: Self.now - 100)
    #expect(await rig.until { rig.model.core.launchCheck == .confirmed })
  }

  @Test func aSavedClipSkipsTheCheck() {
    let rig = WatchRig(timing: timing())
    rig.clips.seed(
      PendingWatchTurn(id: "T9", path: "/durable/T9.m4a", input: "Watch", durationMs: 1_000))
    rig.start()
    #expect(!rig.model.core.isChecking)
    #expect(rig.model.core.launchCheck == .confirmed)
    #expect(rig.model.status.errorKind == .delivery)
  }

  @Test func tappingTheOrbEndsTheCheck() async {
    let rig = launch()
    rig.model.tap()
    #expect(!rig.model.core.isChecking)
    #expect(await rig.until { rig.model.state == .listening })
  }

  @Test func aWatchThatDoesNotCheckBehavesAsBefore() {
    let rig = launch(giveUp: nil)
    #expect(!rig.model.core.isChecking)
  }

  @Test func theOutcomeAndTimeAreRecordedWithoutAnyContent() async {
    let telemetry = RecordingTelemetry()
    let rig = launch(reply: snapshot(.idle, revision: Self.now - 100), telemetry: telemetry)
    rig.link.emit(.activated(failed: false))
    #expect(await rig.until { !rig.model.core.isChecking })
    let checked = telemetry.events.compactMap { event -> LaunchCheckOutcome? in
      if case .watchLaunchChecked(let outcome, _) = event { return outcome }
      return nil
    }
    #expect(checked == [.answered])
  }
}

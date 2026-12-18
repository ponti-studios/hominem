import VoiceTelemetry
import WatchDecision
import WatchLinkModel
import Foundation
import Testing

private final class Clock: @unchecked Sendable {
  private let lock = NSLock()
  private var value: Double

  init(_ value: Double) {
    self.value = value
  }

  func next() -> Double {
    lock.withLock {
      value += 1
      return value
    }
  }
}

@Suite struct TelemetryEventTests {
  @Test func callsAndMarksReadAsOneContentFreeLineEach() {
    #expect(
      TelemetryEvent.call(.hear, ms: 812.4, status: 400, failure: .clientError, attempt: 1).line
        == "call hear 812ms status=400 attempt=1 failure=clientError")
    #expect(
      TelemetryEvent.call(.speech, ms: 90, status: 200, failure: nil, attempt: 2).line
        == "call speech 90ms status=200 attempt=2")
    #expect(
      TelemetryEvent.mark(.replyFirstText, ms: 1800.9, turn: "t1").line
        == "mark replyFirstText 1800ms turn=t1")
    #expect(TelemetryEvent.mark(.tapSend, ms: 0, turn: nil).line == "mark tapSend 0ms")
  }

  @Test func controlAndDeviceEventsKeepToKindsAndNumbers() {
    #expect(
      TelemetryEvent.headsetPress(.doublePress, .paused).line == "headset doublePress paused")
    #expect(
      TelemetryEvent.micOpened(ms: 1530, route: .headphones).line
        == "mic opened 1530ms route=headphones")
    #expect(
      TelemetryEvent.micFailed(code: 7, attempts: 3, app: .background).line
        == "mic failed code=7 attempts=3 app=background")
    #expect(
      TelemetryEvent.startRequest(.intent, .requested, app: .background).line
        == "start intent requested app=background")
  }

  @Test func theLogKeepsOnlyTheNewestLinesAndDatesThem() {
    let clock = Clock(0)
    let log = TelemetryLog(
      limit: 3,
      now: { Date(timeIntervalSince1970: clock.next()) }
    )
    for index in 1...5 { log.record(.step(.transcribing, ms: Double(index), turn: nil)) }
    #expect(
      log.entries.map(\.text) == [
        "step transcribing 3ms", "step transcribing 4ms", "step transcribing 5ms",
      ])
    #expect(log.text.split(separator: "\n").count == 3)
    #expect(log.text.contains("1970-01-01T00:00:03Z"))
  }

  @Test func anEventFansOutToEverySink() {
    let one = RecordingTelemetry()
    let two = RecordingTelemetry()
    TelemetryFanOut([one, two]).record(.storeReset)
    #expect(one.events == [.storeReset])
    #expect(two.events == [.storeReset])
  }
}

@Suite struct WatchTelemetryTests {
  private func snapshot(
    _ state: ConversationState, _ phase: ProcessingPhase = .idle, revision: Double
  ) -> WatchStatus {
    WatchStatus(
      conversationState: state, processingPhase: phase, phoneLinkState: .connected,
      errorMessage: nil,
      deliveryState: .none, errorKind: nil, revision: revision, activeConversation: nil)
  }

  private func links(_ effects: [WatchEffect]) -> [LinkEvent] {
    effects.compactMap { effect in
      if case .telemetry(.link(let event, _, _)) = effect { return event }
      return nil
    }
  }

  @Test func theWatchReportsWhatItDidWithEachSnapshot() {
    var core = WatchCore()
    #expect(
      links(core.apply(snapshot(.thinking, .transcribing, revision: 5), dismissedErrorRevision: 0))
        == [.statusApplied])
    #expect(
      links(core.apply(snapshot(.thinking, .responding, revision: 4), dismissedErrorRevision: 0))
        == [.statusIgnoredStale])
    core.isRecording = true
    #expect(
      links(core.apply(snapshot(.idle, revision: 6), dismissedErrorRevision: 0)) == [.statusHeld])
  }

  @Test func theWatchReportsAnErrorItAlreadyAnswered() {
    var core = WatchCore()
    let answered = WatchStatus(
      conversationState: .error, processingPhase: .idle, phoneLinkState: .connected,
      errorMessage: "x", deliveryState: .none, errorKind: .processing, revision: 3,
      activeConversation: nil)
    #expect(links(core.apply(answered, dismissedErrorRevision: 3)) == [.statusIgnoredAcknowledged])
  }

  @Test func theWatchReportsAClipThePhoneAcknowledged() {
    var core = WatchCore()
    core.hasPendingTurn = true
    core.updateLocal(state: .thinking, phase: .stopping, error: nil)
    #expect(
      links(core.clipDelivered(ofPendingClip: true, dismissedErrorRevision: 0)) == [
        .clipAcknowledged
      ])
    #expect(links(core.clipDelivered(ofPendingClip: false, dismissedErrorRevision: 0)).isEmpty)
  }
}

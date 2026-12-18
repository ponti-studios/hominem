import VoiceTelemetry
import WatchLinkModel
import Foundation
import Testing


/// How long a clip takes to reach the phone, measured on the Watch from sending to the phone's note.
@MainActor
struct WatchTransferTests {
  private func send(_ rig: WatchRig) async {
    rig.start()
    rig.model.tap()
    #expect(await rig.until { rig.model.state == .listening })
    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 1 })
  }

  private func delivered(_ telemetry: RecordingTelemetry) -> [(ms: Double, reachable: Bool)] {
    telemetry.events.compactMap { event in
      if case .clipDelivered(let ms, let reachable) = event { return (ms, reachable) }
      return nil
    }
  }

  @Test func theTimeFromSendingToThePhonesNoteIsRecorded() async {
    let telemetry = RecordingTelemetry()
    let rig = WatchRig(telemetry: telemetry)
    await send(rig)
    try? await Task.sleep(nanoseconds: 30_000_000)
    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T1"))
    #expect(await rig.until { !delivered(telemetry).isEmpty })
    let measured = delivered(telemetry)
    #expect(measured.count == 1)
    #expect(measured[0].ms >= 25 && measured[0].ms < 2_000)
    #expect(measured[0].reachable)
  }

  @Test func itSaysWhetherThePhoneWasReachableWhenTheClipWasSent() async {
    let telemetry = RecordingTelemetry()
    let rig = WatchRig(telemetry: telemetry)
    rig.link.info = WatchLinkInfo(isReachable: false)
    await send(rig)
    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T1"))
    #expect(await rig.until { !delivered(telemetry).isEmpty })
    #expect(delivered(telemetry)[0].reachable == false)
  }

  @Test func aNoteForAClipTheWatchDoesNotHoldRecordsNothing() async {
    let telemetry = RecordingTelemetry()
    let rig = WatchRig(telemetry: telemetry)
    await send(rig)
    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "OTHER"))
    try? await Task.sleep(nanoseconds: 50_000_000)
    #expect(delivered(telemetry).isEmpty)
  }

  @Test func aRetryKeepsTheFirstStartSoTheWholeWaitIsMeasured() async {
    let telemetry = RecordingTelemetry()
    let rig = WatchRig(telemetry: telemetry)
    await send(rig)
    try? await Task.sleep(nanoseconds: 60_000_000)
    rig.link.emit(.transferFinished(turnId: "T1", failed: true))
    #expect(await rig.until { rig.model.status.errorKind == .delivery })
    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 2 })
    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T1"))
    #expect(await rig.until { !delivered(telemetry).isEmpty })
    #expect(delivered(telemetry)[0].ms >= 55)
  }

  @Test func aRelaunchKeepsTheFirstSendTimeAndReachability() async {
    // The clip was sent 2 s ago with the phone out of reach, then the Watch app was relaunched.
    var timing = WatchTiming()
    timing.checkGiveUp = nil
    timing.now = { 10_000 }
    let telemetry = RecordingTelemetry()
    let rig = WatchRig(timing: timing, telemetry: telemetry)
    rig.clips.seed(
      PendingWatchTurn(
        id: "T7", path: "/durable/T7.m4a", input: "Watch", durationMs: 1_000, sentAt: 8_000,
        reachableAtSend: false))
    rig.start()
    rig.link.emit(.clipNote(command: "watch-recording-received", turnId: "T7"))
    #expect(await rig.until { !delivered(telemetry).isEmpty })
    #expect(delivered(telemetry)[0].ms == 2_000)
    #expect(delivered(telemetry)[0].reachable == false)
  }

  @Test func theSendTimeIsSavedWithTheClipAndNotReplacedByARetry() async {
    let rig = WatchRig()
    await send(rig)
    let first = rig.clips.saved?.sentAt
    #expect(first != nil)
    #expect(rig.clips.saved?.reachableAtSend == true)
    try? await Task.sleep(nanoseconds: 20_000_000)
    rig.link.emit(.transferFinished(turnId: "T1", failed: true))
    #expect(await rig.until { rig.model.status.errorKind == .delivery })
    rig.model.tap()
    #expect(await rig.until { rig.link.transfers.count == 2 })
    #expect(rig.clips.saved?.sentAt == first)
  }

  @Test func aClipSavedBeforeTheseFieldsExistedStillLoadsAndRecordsNothing() throws {
    let old = #"{"id":"T1","path":"/p.m4a","input":"Watch","durationMs":900}"#
    let turn = try JSONDecoder().decode(PendingWatchTurn.self, from: Data(old.utf8))
    #expect(turn.sentAt == nil && turn.reachableAtSend == nil)
  }

  @Test func theLineHoldsOnlyNumbersAndFlags() {
    #expect(
      TelemetryEvent.clipDelivered(ms: 1_180.4, reachableAtSend: true).line
        == "clip delivered 1180ms reachable=true")
  }
}

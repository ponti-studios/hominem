import Foundation
import Testing
import WatchLinkModel

struct WatchLinkContractTests {
  @Test func phoneAndWatchUseTheSameStateValues() {
    #expect(ConversationState.listening.rawValue == "LISTENING")
    #expect(PhoneLinkState.connected.rawValue == "CONNECTED")
    #expect(DeliveryState.queued.rawValue == "QUEUED")
  }

  @Test func aPendingWatchTurnKeepsItsDeliveryStateAcrossRelaunch() throws {
    let turn = PendingWatchTurn(
      id: "turn-1", path: "clip.m4a", input: "Watch", durationMs: 1200,
      sentAt: 42, reachableAtSend: false)
    let decoded = try JSONDecoder().decode(PendingWatchTurn.self, from: JSONEncoder().encode(turn))
    #expect(decoded == turn)
  }
}

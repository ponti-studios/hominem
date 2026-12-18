import Foundation
import Testing
import WatchLinkModel

struct WatchStatusTests {
  private let validPayload: [String: Any] = [
    "conversationState": "THINKING",
    "processingPhase": "transcribing",
    "phoneLinkState": "CONNECTED",
  ]

  @Test func parsesRequiredFieldsAndDefaultsOptionalFields() throws {
    let status = try #require(WatchStatus(payload: validPayload))
    #expect(status.conversationState == .thinking)
    #expect(status.processingPhase == .transcribing)
    #expect(status.phoneLinkState == .connected)
    #expect(status.deliveryState == .none)
    #expect(status.errorKind == nil)
    #expect(status.errorMessage == nil)
    #expect(status.revision == nil)
    #expect(status.playbackPaused == false)
  }

  @Test func parsesOfflineAndQueuedTurns() throws {
    var payload = validPayload
    payload["offline"] = true
    payload["queuedTurns"] = 2
    let status = try #require(WatchStatus(payload: payload))
    #expect(status.offline)
    #expect(status.queuedTurns == 2)
    #expect(try #require(WatchStatus(payload: validPayload)).offline == false)
  }

  @Test func parsesPausedPlayback() throws {
    var payload = validPayload
    payload["playbackPaused"] = true
    #expect(try #require(WatchStatus(payload: payload)).playbackPaused)
  }

  @Test func canCreateStatusWithoutTransportPayload() {
    let status = WatchStatus(
      conversationState: .idle,
      processingPhase: .idle,
      phoneLinkState: .connecting,
      errorMessage: nil
    )
    #expect(status.revision == nil)
    #expect(status.conversationState == .idle)
    #expect(status.processingPhase == .idle)
    #expect(status.phoneLinkState == .connecting)
    #expect(status.deliveryState == .none)
    #expect(status.errorKind == nil)
    #expect(status.errorMessage == nil)
  }

  @Test func parsesOptionalFields() throws {
    var payload = validPayload
    payload["deliveryState"] = "TRANSFERRING"
    payload["errorKind"] = "DELIVERY"
    payload["errorMessage"] = "Try again"
    payload["revision"] = NSNumber(value: 12)
    let status = try #require(WatchStatus(payload: payload))
    #expect(status.deliveryState == .transferring)
    #expect(status.errorKind == .delivery)
    #expect(status.errorMessage == "Try again")
    #expect(status.revision == 12)
  }

  @Test func parsesConversationsAndDropsMalformedEntries() throws {
    var payload = validPayload
    payload["conversation"] = ["id": "c1", "title": "Autism and dismissal"]
    payload["conversations"] = [
      [
        "id": "c1", "title": "Autism and dismissal",
        "updatedAt": NSNumber(value: 1_700_000_000_000),
      ],
      ["id": "c2", "title": "River tides"],
      ["title": "No id"],
      ["id": "", "title": "Empty id"],
    ]
    let status = try #require(WatchStatus(payload: payload))
    #expect(status.activeConversation == WatchConversation(id: "c1", title: "Autism and dismissal"))
    #expect(status.recentConversations.map(\.id) == ["c1", "c2"])
    #expect(status.recentConversations[0].updatedAt == 1_700_000_000_000)
    #expect(status.recentConversations[1].updatedAt == nil)
  }

  @Test func olderPhonesWithoutConversationsStillParse() throws {
    let status = try #require(WatchStatus(payload: validPayload))
    #expect(status.activeConversation == nil)
    #expect(status.recentConversations.isEmpty)
  }

  @Test(arguments: [
    "conversationState", "processingPhase", "phoneLinkState",
  ])
  func rejectsMissingRequiredField(_ missingField: String) {
    var payload = validPayload
    payload.removeValue(forKey: missingField)
    #expect(WatchStatus(payload: payload) == nil)
  }

  @Test func rejectsUnknownRequiredValues() {
    var payload = validPayload
    payload["conversationState"] = "UNKNOWN"
    #expect(WatchStatus(payload: payload) == nil)
    payload = validPayload
    payload["processingPhase"] = "UNKNOWN"
    #expect(WatchStatus(payload: payload) == nil)
    payload = validPayload
    payload["phoneLinkState"] = "UNKNOWN"
    #expect(WatchStatus(payload: payload) == nil)
  }

  @Test func unknownOptionalValuesUseSafeDefaults() throws {
    var payload = validPayload
    payload["deliveryState"] = "FUTURE_DELIVERY"
    payload["errorKind"] = "FUTURE_ERROR"
    let status = try #require(WatchStatus(payload: payload))
    #expect(status.deliveryState == .none)
    #expect(status.errorKind == nil)
  }

  @Test(arguments: [
    (PhoneLinkState.connected, "Connected"),
    (.connecting, "Connecting"),
    (.waiting, "Waiting for iPhone"),
    (.failed, "iPhone didn’t respond"),
    (.unavailable, "Unavailable"),
  ])
  func phoneLinkLabels(_ state: PhoneLinkState, _ expected: String) {
    #expect(state.label == expected)
  }
}

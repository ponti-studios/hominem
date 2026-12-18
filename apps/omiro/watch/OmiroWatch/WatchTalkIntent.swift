import AppIntents
import Foundation
import WatchKit

extension Notification.Name {
  static let omiroWatchStartRequested = Notification.Name("OmiroWatchStartRequested")
}

final class WatchStartRequest {
  static let shared = WatchStartRequest()
  private var pending = false

  func request() {
    pending = true
    NotificationCenter.default.post(name: .omiroWatchStartRequested, object: nil)
  }

  func consume() -> Bool {
    defer { pending = false }
    return pending
  }
}

struct WatchTalkIntent: AppIntent {
  static var title: LocalizedStringResource = "Talk to Omiro"
  static var description = IntentDescription("Opens Omiro and starts listening.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    WatchStartRequest.shared.request()
    return .result()
  }
}

struct WatchShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: WatchTalkIntent(),
      phrases: ["Talk to \(.applicationName)", "Start \(.applicationName)"],
      shortTitle: "Talk to Omiro",
      systemImageName: "mic.circle.fill"
    )
  }
}

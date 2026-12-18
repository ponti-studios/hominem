import AppIntents
import Foundation
import WatchKit

// Swift: this mirrors ios/Omiro/TalkIntent.swift for the Watch: a mailbox object, plus an App
// Intent so the Action Button on Apple Watch Ultra (or Siri) can start a recording.
extension Notification.Name {
  static let omiroWatchStartRequested = Notification.Name("OmiroWatchStartRequested")
}

/// A request from the Action Button (Apple Watch Ultra) or Siri to start listening.
/// The app may not be running yet, so the request waits here until the UI is ready for it.
final class WatchStartRequest {
  static let shared = WatchStartRequest()
  private var pending = false

  func request() {
    pending = true
    NotificationCenter.default.post(name: .omiroWatchStartRequested, object: nil)
  }

  /// Returns true once for each request.
  func consume() -> Bool {
    defer { pending = false }
    return pending
  }
}

/// "Talk to Omiro": opens the Watch app and starts listening. Assign it in the Watch's
/// Settings > Action Button > Action > Shortcut (Apple Watch Ultra), or ask Siri.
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

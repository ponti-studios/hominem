import AppIntents
import Foundation
import ThamesCore
import UIKit

// Swift: `NotificationCenter` is a global event bus (like a Node EventEmitter shared by the app).
// Names are declared as static constants so typos are caught.
extension Notification.Name {
  static let thamesStartRequested = Notification.Name("ThamesStartRequested")
  static let thamesFileReceived = Notification.Name("ThamesFileReceived")
}

// Swift: a singleton: `static let shared = FileRequest()` is the one instance, created lazily and
// thread-safely the first time it is read. Used here as a mailbox between iOS (which gives the app
// a file URL) and the conversation model (which asks for it once history has loaded).
/// Files shared with Thames (from Files, Mail or Safari). Each is copied into the app's own cache
/// first, since the one iOS hands over can disappear, and the app may not be running yet.
final class FileRequest {
  static let shared = FileRequest()
  private var paths: [String] = []
  /// Files that could not be copied, counted until the app can tell the person.
  private var failures = 0

  // Swift: `startAccessingSecurityScopedResource()` asks iOS for temporary permission to read a
  // file outside the app's sandbox (Files, iCloud). `defer` guarantees the permission is released.
  func receive(_ url: URL) {
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("incoming", isDirectory: true)
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    let copy = folder.appendingPathComponent(url.lastPathComponent)
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try FileManager.default.copyItem(at: url, to: copy)
    } catch {
      NSLog("Thames could not copy the shared file: %@", "\(error)")
      failures += 1
      NotificationCenter.default.post(name: .thamesFileReceived, object: nil)
      return
    }
    paths.append(copy.path)
    NotificationCenter.default.post(name: .thamesFileReceived, object: nil)
  }

  /// How many shared files failed to copy since the last call.
  func consumeFailures() -> Int {
    defer { failures = 0 }
    return failures
  }

  /// The files waiting to be opened; each is returned once.
  func consume() -> [String] {
    defer { paths = [] }
    return paths
  }
}

/// A request from outside the app (Siri, the Action Button, Spotlight) to start listening.
/// The app may not be running yet, so the request waits here until JavaScript is ready for it.
final class StartRequest {
  static let shared = StartRequest()
  private var pending = false

  func request(_ source: StartSource = .intent) {
    Diagnostics.telemetry.record(.startRequest(source, .requested, app: Self.appState()))
    pending = true
    NotificationCenter.default.post(name: .thamesStartRequested, object: nil)
  }

  /// Whether the app is on screen. Read on the main thread, which is where requests arrive.
  static func appState() -> AppForeground {
    let state =
      Thread.isMainThread
      ? UIApplication.shared.applicationState
      : DispatchQueue.main.sync { UIApplication.shared.applicationState }
    switch state {
    case .active: return .active
    case .inactive: return .inactive
    default: return .background
    }
  }

  /// Returns true once for each request.
  func consume() -> Bool {
    defer { pending = false }
    return pending
  }
}

// Swift: an App Intent is how an action appears in Siri, Shortcuts and the Action Button. It is a
// struct with a `title` and a `perform()` function. `@available(iOS 16.0, *)` says it needs iOS 16.
// `some IntentResult` is an opaque return type: "something that conforms to IntentResult".
/// "Talk to Thames": opens the app and starts listening. Add it to the Action Button in
/// Settings > Action Button > Shortcut, or say "Talk to Thames" to Siri.
@available(iOS 16.0, *)
struct TalkToThamesIntent: AppIntent {
  static var title: LocalizedStringResource = "Talk to Thames"
  static var description = IntentDescription("Opens Thames and starts listening.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    StartRequest.shared.request()
    return .result()
  }
}

@available(iOS 16.0, *)
struct ThamesShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: TalkToThamesIntent(),
      phrases: [
        "Talk to \(.applicationName)", "Start \(.applicationName)",
        "Listen with \(.applicationName)",
      ],
      shortTitle: "Talk to Thames",
      systemImageName: "mic.circle.fill"
    )
  }
}

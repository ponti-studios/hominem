import SwiftUI
import WatchRuntime

// THE WATCH APP ENTRY POINT. SwiftUI apps declare their root as an `App` struct. Read this like a
// top-level React component: `body` returns a `Scene`, whose `WindowGroup` holds the root view
// `WatchHome`.
// Swift: `@StateObject` owns an observable object for the lifetime of the view, like `useRef`
// plus a store: `makeWatchModel()` is called once. `@Environment(\.scenePhase)` reads a value
// from the environment, like `useContext`: here, whether the app is active or in the background.
@main
struct OmiroWatchApp: App {
  @StateObject private var controller = makeWatchModel()
  @Environment(\.scenePhase) private var scenePhase

  // Swift: the chained `.onReceive` and `.task` calls are modifiers that attach
  // behaviour to the view, like props/effects. `.task { ... }` runs async work when the view
  // appears (and cancels it when it disappears), similar to `useEffect` with an async function.
  // `.task(id: scenePhase)` re-runs it whenever `scenePhase` changes, like a dependency array.
  var body: some Scene {
    WindowGroup {
      WatchHome(controller: controller)
        .onReceive(NotificationCenter.default.publisher(for: .omiroWatchStartRequested)) { _ in
          startIfRequested()
        }
        .task {
          startIfRequested()
        }
        // Ask the phone for its state whenever the Watch comes forward, and keep asking while it
        // stays up, so it never shows a conversation the phone has already moved on from.
        .task(id: scenePhase) {
          guard scenePhase == .active else { return }
          while !Task.isCancelled {
            controller.refreshFromPhone()
            try? await Task.sleep(for: .seconds(4))
          }
        }
    }
  }

  /// Starts listening for an Action Button or Siri request. A press while recording does nothing,
  /// so it never ends a recording by accident; during a reply it interrupts and starts listening.
  private func startIfRequested() {
    guard WatchStartRequest.shared.consume() else { return }
    controller.requestRecording()
  }
}

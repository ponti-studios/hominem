import SwiftUI
import WatchRuntime

@main
struct OmiroWatchApp: App {
  @StateObject private var controller = makeWatchModel()
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      WatchHome(controller: controller)
        .onReceive(NotificationCenter.default.publisher(for: .omiroWatchStartRequested)) { _ in
          startIfRequested()
        }
        .task {
          startIfRequested()
        }
        .task(id: scenePhase) {
          guard scenePhase == .active else { return }
          while !Task.isCancelled {
            controller.refreshFromPhone()
            try? await Task.sleep(for: .seconds(4))
          }
        }
    }
  }

  private func startIfRequested() {
    guard WatchStartRequest.shared.consume() else { return }
    controller.requestRecording()
  }
}

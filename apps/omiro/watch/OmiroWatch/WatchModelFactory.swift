import Foundation
import WatchRuntime

@MainActor
func makeWatchModel() -> WatchModel {
  let model = WatchModel(
    link: SessionLink(), recorder: MicRecorder(), clips: DiskClips(), haptics: WristHaptics(),
    log: { NSLog("Omiro Watch %@", $0) })
  model.start()
  #if DEBUG
    seedDemo(model)
  #endif
  return model
}

import WatchKit
import WatchLinkModel

final class WristHaptics: WatchHaptics, @unchecked Sendable {
  func play(_ haptic: WatchHaptic) {
    let type: WKHapticType
    switch haptic {
    case .click: type = .click
    case .start: type = .start
    case .stop: type = .stop
    case .success: type = .success
    case .failure: type = .failure
    }
    WKInterfaceDevice.current().play(type)
  }
}

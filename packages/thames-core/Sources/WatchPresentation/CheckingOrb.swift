import Foundation

// Swift: this file holds the pure rules for the dot sphere the Watch shows while it checks the
// phone. The drawing is in the Watch app (it needs SwiftUI); the choices (which colour is a dot,
// how old a state is) are here so they can be tested with plain numbers.
/// The colours of the Watch's "checking iPhone" orb. Blue is the default; the rainbow is a setting.
public enum CheckingStyle: String, CaseIterable, Sendable {
  case blue, rainbow

  /// The key the Watch saves the style under, and the phone's context carries it by.
  public static let key = "checkingStyle"

  /// An unknown or missing value is the default.
  public init(saved: Any?) {
    self = (saved as? String).flatMap(CheckingStyle.init(rawValue:)) ?? .blue
  }
}

/// A colour as red, green and blue between 0 and 1.
public struct DotColor: Equatable, Sendable {
  public let red: Double
  public let green: Double
  public let blue: Double
}

// Swift: `static let` inside an enum with no cases is the usual way to make a namespace of constants.
public enum CheckingDots {
  /// The waiting colour the Watch already uses: pine, the calm orb's ring.
  public static let blue = DotColor(red: 0.192, green: 0.455, blue: 0.561)

  /// The six stripes, top to bottom: love, rose, gold, foam, pine, iris (the Rose Pine hues).
  public static let stripes = [
    DotColor(red: 0.922, green: 0.435, blue: 0.573),
    DotColor(red: 0.922, green: 0.737, blue: 0.729),
    DotColor(red: 0.965, green: 0.757, blue: 0.467),
    DotColor(red: 0.612, green: 0.812, blue: 0.847),
    DotColor(red: 0.192, green: 0.455, blue: 0.561),
    DotColor(red: 0.769, green: 0.655, blue: 0.906),
  ]

  /// The colour of a dot. `height` runs from 0 at the top of the sphere to 1 at the bottom, and
  /// `drift` (0 up to 1, wrapping) slides the stripes down: at drift 1/6 the red stripe is where the orange
  /// one was, so the colours flow while the Watch waits.
  public static func color(style: CheckingStyle, height: Double, drift: Double) -> DotColor {
    guard style == .rainbow else { return blue }
    var position = (height - drift).truncatingRemainder(dividingBy: 1)
    if position < 0 { position += 1 }
    return stripes[min(stripes.count - 1, Int(position * Double(stripes.count)))]
  }
}

/// How the Watch says how old its last state is: "Last seen 12 min".
public enum LastSeen {
  /// Nil when the age is not known. Under a minute says "just now" so it never claims a precision
  /// the stamp does not have.
  public static func label(revision: Double?, now: Double) -> String? {
    guard let revision else { return nil }
    let minutes = Int(max(0, now - revision) / 60_000)
    if minutes < 1 { return "Last seen just now" }
    if minutes < 60 { return "Last seen \(minutes) min" }
    let hours = minutes / 60
    if hours < 24 { return "Last seen \(hours) h" }
    return "Last seen \(hours / 24) d"
  }
}

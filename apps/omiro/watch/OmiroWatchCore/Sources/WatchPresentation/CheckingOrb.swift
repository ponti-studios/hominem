import Foundation

public enum CheckingStyle: String, CaseIterable, Sendable {
  case blue, rainbow

  public static let key = "checkingStyle"

  public init(saved: Any?) {
    self = (saved as? String).flatMap(CheckingStyle.init(rawValue:)) ?? .blue
  }
}

public struct DotColor: Equatable, Sendable {
  public let red: Double
  public let green: Double
  public let blue: Double
}

public enum CheckingDots {
  public static let blue = DotColor(red: 0.192, green: 0.455, blue: 0.561)

  public static let stripes = [
    DotColor(red: 0.922, green: 0.435, blue: 0.573),
    DotColor(red: 0.922, green: 0.737, blue: 0.729),
    DotColor(red: 0.965, green: 0.757, blue: 0.467),
    DotColor(red: 0.612, green: 0.812, blue: 0.847),
    DotColor(red: 0.192, green: 0.455, blue: 0.561),
    DotColor(red: 0.769, green: 0.655, blue: 0.906),
  ]

  public static func color(style: CheckingStyle, height: Double, drift: Double) -> DotColor {
    guard style == .rainbow else { return blue }
    var position = (height - drift).truncatingRemainder(dividingBy: 1)
    if position < 0 { position += 1 }
    return stripes[min(stripes.count - 1, Int(position * Double(stripes.count)))]
  }
}

public enum LastSeen {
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

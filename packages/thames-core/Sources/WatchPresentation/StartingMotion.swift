import Foundation

public enum StartingMotion {
  public static let warmSeconds = 0.9
  public static let fadeInSeconds = 0.2
  public static let contractSeconds = 0.4

  public static let idle = DotColor(red: 0.431, green: 0.416, blue: 0.525)
  public static let listening = DotColor(red: 0.612, green: 0.812, blue: 0.847)

  public struct Frame: Equatable, Sendable {
    public var sphereOpacity: Double
    public var sphereRadius: Double
    public var spin: Double
    public var color: DotColor
    public var orbOpacity: Double
    public var orbScale: Double

    public static let rest = Frame(
      sphereOpacity: 0, sphereRadius: 1, spin: 0, color: idle, orbOpacity: 1, orbScale: 1)
  }

  public static func frame(sinceTap: Double?, sinceLive: Double?, reduceMotion: Bool) -> Frame {
    guard let sinceTap else { return .rest }
    let fade: (Double) -> Double = { reduceMotion ? ($0 > 0 ? 1 : 0) : smooth($0) }
    let into = fade(sinceTap / fadeInSeconds)
    let warmth = reduceMotion ? 0 : smooth(sinceTap / warmSeconds)
    let live = sinceLive.map { fade($0 / contractSeconds) } ?? 0
    return Frame(
      sphereOpacity: (0.35 + 0.65 * warmth) * into * (1 - live),
      sphereRadius: 1 - (2.0 / 3) * live,
      spin: reduceMotion ? 0.6 : spin(after: sinceTap),
      color: mix(idle, listening, warmth),
      orbOpacity: sinceLive == nil ? 1 - into : live,
      orbScale: sinceLive == nil ? 1 : 0.5 + 0.5 * live)
  }

  public static func spin(after seconds: Double) -> Double {
    let warmed = min(seconds, warmSeconds) / warmSeconds
    let area = warmSeconds * (pow(warmed, 3) - pow(warmed, 4) / 2) + max(0, seconds - warmSeconds)
    return 0.8 * seconds + 2.2 * area
  }

  private static func smooth(_ value: Double) -> Double {
    let clamped = min(1, max(0, value))
    return clamped * clamped * (3 - 2 * clamped)
  }

  private static func mix(_ from: DotColor, _ to: DotColor, _ amount: Double) -> DotColor {
    DotColor(
      red: from.red + (to.red - from.red) * amount,
      green: from.green + (to.green - from.green) * amount,
      blue: from.blue + (to.blue - from.blue) * amount)
  }
}

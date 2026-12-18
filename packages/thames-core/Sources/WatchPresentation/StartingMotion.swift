import Foundation

// Swift: like CheckingOrb.swift, this holds only the numbers. The Watch app draws them; because they
// are plain functions of time they can be tested without a screen.
/// What the Watch shows in the moment after a tap, while its microphone opens (option 2 of
/// docs/motion/watch-starting.html): a dim, slow muted sphere appears, warms to foam and speeds up,
/// and holds. When the microphone is live it contracts into the listening orb.
///
/// The Watch is not told how far along the microphone is, so before it is live everything runs on
/// the time since the tap alone (about 0.9 s, then it holds). Only the live moment starts the
/// contraction.
public enum StartingMotion {
  /// How long the warming takes before it holds.
  public static let warmSeconds = 0.9
  /// The idle orb fades out and the sphere fades in over this long after the tap.
  public static let fadeInSeconds = 0.2
  /// The sphere contracts into the listening orb over this long once the microphone is live.
  public static let contractSeconds = 0.4

  /// The idle orb's ring (muted) and the listening orb's ring (foam), the two ends of the warm-up.
  public static let idle = DotColor(red: 0.431, green: 0.416, blue: 0.525)
  public static let listening = DotColor(red: 0.612, green: 0.812, blue: 0.847)

  /// Everything the screen needs for one instant. Opacities are 0 to 1; `sphereRadius` is a
  /// fraction of the full sphere; `spin` is the turn in radians.
  public struct Frame: Equatable, Sendable {
    public var sphereOpacity: Double
    public var sphereRadius: Double
    public var spin: Double
    public var color: DotColor
    public var orbOpacity: Double
    public var orbScale: Double

    /// Nothing is starting: the ordinary orb, and no sphere.
    public static let rest = Frame(
      sphereOpacity: 0, sphereRadius: 1, spin: 0, color: idle, orbOpacity: 1, orbScale: 1)
  }

  /// The frame for `sinceTap` seconds after the tap (nil when nothing is starting) and `sinceLive`
  /// seconds after the microphone went live (nil while it has not). With Reduce Motion every
  /// transition is a step: the sphere is there, still and dim, until the microphone is live, then
  /// the orb.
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

  /// The angle turned `seconds` after the tap. The speed eases from 0.8 to 3 radians a second as it
  /// warms, so this is that speed added up, and the sphere never jumps as it speeds up.
  public static func spin(after seconds: Double) -> Double {
    let warmed = min(seconds, warmSeconds) / warmSeconds
    // The area under the smoothstep curve while warming, then the full speed once it holds.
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

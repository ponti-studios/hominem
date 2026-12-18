import SwiftUI

/// The studio's sand identity, in the shape a generated token file will
/// eventually carry. Every colour a `HominemAuthUI` view draws comes from
/// here; nothing outside this file names a colour or a radius.
public enum PontiTokens {
  public struct ColorTheme {
    public let background: Color
    public let card: Color
    public let secondary: Color
    public let popover: Color
    public let muted: Color
    public let textPrimary: Color
    public let textSecondary: Color
    public let primary: Color
    public let primaryForeground: Color
    public let accent: Color
    public let accentForeground: Color
    public let destructive: Color
    public let destructiveSubtle: Color
    public let textDestructive: Color
    public let borderDefault: Color
    public let controlBorder: Color
    public let focusRing: Color
  }

  public static let light: ColorTheme = ColorTheme(
    background: Color(pontiHex: 0xF6F3EC),
    card: Color(pontiHex: 0xFFFFFF),
    secondary: Color(pontiHex: 0xEBE6DA),
    popover: Color(pontiHex: 0xFFFFFF),
    muted: Color(pontiHex: 0xF2EEE5),
    textPrimary: Color(pontiHex: 0x1B1A17),
    textSecondary: Color(pontiHex: 0x5E594F),
    primary: Color(pontiHex: 0x2F5D50),
    primaryForeground: Color(pontiHex: 0xFFFFFF),
    accent: Color(pontiHex: 0xE7EDE7),
    accentForeground: Color(pontiHex: 0x2F5D50),
    destructive: Color(pontiHex: 0x8A2B22),
    destructiveSubtle: Color(pontiHex: 0xF6DDD9),
    textDestructive: Color(pontiHex: 0x8A2B22),
    borderDefault: Color(pontiHex: 0xE3DDCC),
    controlBorder: Color(pontiHex: 0xB9B2A3),
    focusRing: Color(pontiHex: 0x2F5D50)
  )

  public static let dark: ColorTheme = ColorTheme(
    background: Color(pontiHex: 0x141310),
    card: Color(pontiHex: 0x1C1A16),
    secondary: Color(pontiHex: 0x2A2620),
    popover: Color(pontiHex: 0x1C1A16),
    muted: Color(pontiHex: 0x181713),
    textPrimary: Color(pontiHex: 0xEDEAE2),
    textSecondary: Color(pontiHex: 0xA9A396),
    primary: Color(pontiHex: 0x8FC1AE),
    primaryForeground: Color(pontiHex: 0x0F1A16),
    accent: Color(pontiHex: 0x1E2A24),
    accentForeground: Color(pontiHex: 0x8FC1AE),
    destructive: Color(pontiHex: 0xFFB3AA),
    destructiveSubtle: Color(pontiHex: 0x2E1B18),
    textDestructive: Color(pontiHex: 0xFFB3AA),
    borderDefault: Color(pontiHex: 0x332F28),
    controlBorder: Color(pontiHex: 0x4A453B),
    focusRing: Color(pontiHex: 0x8FC1AE)
  )

  public static func theme(for scheme: ColorScheme) -> ColorTheme {
    scheme == .dark ? dark : light
  }

  public enum Radius {
    public static let sm: CGFloat = 4
    public static let md: CGFloat = 6
    public static let lg: CGFloat = 8
    public static let control: CGFloat = 12
  }
}

// The hex init sits in one private extension on purpose: as a `private init`
// member of an internal extension, the overload set makes `ColorTheme`'s
// 17-colour literal too expensive to type-check.
// swift-format-ignore: NoAccessLevelOnExtensionDeclaration
private extension Color {
  init(pontiHex hex: UInt32) {
    self.init(
      .sRGB,
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255,
      opacity: 1
    )
  }
}

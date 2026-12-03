// Generated from packages/design-tokens/tokens by `pnpm tokens:build`. Do not edit.
import SwiftUI

public enum PontiAuthTokens {
  public static let radius: CGFloat = 12

  public enum Light {
    public static let background = Color(pontiHex: 0xF6F3EC)
    public static let border = Color(pontiHex: 0xB9B2A3)
    public static let card = Color(pontiHex: 0xFFFFFF)
    public static let danger = Color(pontiHex: 0x8A2B22)
    public static let dangerBackground = Color(pontiHex: 0xF6DDD9)
    public static let muted = Color(pontiHex: 0x5E594F)
    public static let panel = Color(pontiHex: 0xEBE6DA)
    public static let primary = Color(pontiHex: 0x2F5D50)
    public static let primaryText = Color(pontiHex: 0xFFFFFF)
    public static let text = Color(pontiHex: 0x1B1A17)
  }

  public enum Dark {
    public static let background = Color(pontiHex: 0x141310)
    public static let border = Color(pontiHex: 0x4A453B)
    public static let card = Color(pontiHex: 0x1C1A16)
    public static let danger = Color(pontiHex: 0xFFB3AA)
    public static let dangerBackground = Color(pontiHex: 0x2E1B18)
    public static let muted = Color(pontiHex: 0xA9A396)
    public static let panel = Color(pontiHex: 0x2A2620)
    public static let primary = Color(pontiHex: 0x8FC1AE)
    public static let primaryText = Color(pontiHex: 0x0F1A16)
    public static let text = Color(pontiHex: 0xEDEAE2)
  }
}

private extension Color {
  init(pontiHex: UInt32) {
    self.init(
      .sRGB,
      red: Double((pontiHex >> 16) & 0xFF) / 255,
      green: Double((pontiHex >> 8) & 0xFF) / 255,
      blue: Double(pontiHex & 0xFF) / 255,
      opacity: 1
    )
  }
}

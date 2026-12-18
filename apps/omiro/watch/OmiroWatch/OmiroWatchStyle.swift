import SwiftUI
import WatchLinkModel

extension Color {
  init(hex: String) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    var value: UInt64 = 0
    Scanner(string: digits).scanHexInt64(&value)
    let hasAlpha = digits.count == 8
    let shift: UInt64 = hasAlpha ? 8 : 0
    self.init(
      .sRGB,
      red: Double((value >> (16 + shift)) & 0xff) / 255,
      green: Double((value >> (8 + shift)) & 0xff) / 255,
      blue: Double((value >> shift) & 0xff) / 255,
      opacity: hasAlpha ? Double(value & 0xff) / 255 : 1
    )
  }
}

enum WatchPalette {
  static let secondary = Color(hex: "#26233a")
  static let accent = Color(hex: "#403d52")
  static let primaryForeground = Color(hex: "#191724")
  static let textAccent = Color(hex: "#c4a7e7")
  static let watchText = Color(hex: "#e0def4")
  static let watchHint = Color(hex: "#908caa")
  static let watchMeta = Color(hex: "#6e6a86")
  static let watchSoft = Color(hex: "#cfcbe8")
  static let watchAction = Color(hex: "#c4a7e7")
}

enum WatchStatusColors {
  static let connected = Color(hex: "#9ccfd8")
  static let waiting = Color(hex: "#f6c177")
  static let failed = Color(hex: "#eb6f92")
  static let unavailable = Color(hex: "#6e6a86")
}

struct OrbLook {
  let core: Color
  let ring: Color
  let tint: Color

  init(core: Color, ring: Color, tint: Color) {
    self.core = core
    self.ring = ring
    self.tint = tint
  }

  init(state: ConversationState, calm: Bool = false, paused: Bool = false) {
    let shared: OrbLook
    if calm && state == .idle {
      shared = WatchOrbColors.calm
    } else if paused && state == .speaking {
      shared = WatchOrbColors.paused
    } else {
      switch state {
      case .idle: shared = WatchOrbColors.idle
      case .listening: shared = WatchOrbColors.listening
      case .thinking: shared = WatchOrbColors.thinking
      case .speaking: shared = WatchOrbColors.speaking
      case .error: shared = WatchOrbColors.error
      }
    }
    core = shared.core
    ring = shared.ring
    tint = shared.tint
  }
}

enum WatchOrbColors {
  static let idle = OrbLook(core: Color(hex: "#4f4c60"), ring: Color(hex: "#6e6a86"), tint: Color(hex: "#13121b"))
  static let listening = OrbLook(core: Color(hex: "#70959c"), ring: Color(hex: "#9ccfd8"), tint: Color(hex: "#171a22"))
  static let thinking = OrbLook(core: Color(hex: "#b18b56"), ring: Color(hex: "#f6c177"), tint: Color(hex: "#1e191a"))
  static let speaking = OrbLook(core: Color(hex: "#8d78a6"), ring: Color(hex: "#c4a7e7"), tint: Color(hex: "#1a1723"))
  static let paused = OrbLook(core: Color(hex: "#68657a"), ring: Color(hex: "#908caa"), tint: Color(hex: "#16141e"))
  static let calm = OrbLook(core: Color(hex: "#235467"), ring: Color(hex: "#31748f"), tint: Color(hex: "#0e121c"))
  static let error = OrbLook(core: Color(hex: "#a95069"), ring: Color(hex: "#eb6f92"), tint: Color(hex: "#1d121c"))
}

enum WatchOrbMetrics {
  static let grid: Double = 132
  static let segments: Double = 5
  static let segmentGapDegrees: Double = 5
  static let ringRadius: Double = 56
  static let ringWidth: Double = 5
  static let glowRadius: Double = 64
  static let glowOpacity: Double = 0.07
  static let rippleRadius: Double = 47
  static let rippleOpacity: Double = 0.28
  static let rippleWidth: Double = 1
  static let coreRadius: Double = 40
  static let glyphSize: Double = 34
  static let glyphStroke: Double = 2.3
  static let glyphGrid: Double = 24

  static func steps(for phase: ProcessingPhase) -> Int {
    switch phase {
    case .idle, .stopping: return 1
    case .transcribing: return 2
    case .thinking, .responding: return 3
    case .synthesizing: return 4
    case .playing: return 5
    }
  }

  enum Waveform {
    static let bars: [Double] = [8, 18, 28, 14, 8]
    static let width: Double = 4
    static let gap: Double = 4
  }

  enum Dots {
    static let size: Double = 8
    static let gap: Double = 6
  }
}

enum WatchGlyphMetrics {
  enum Think {
    enum Dots {
      static let x: [Double] = [9.4, 12, 14.6]
      static let y: Double = 11.2
      static let r: Double = 1.25
    }
  }

  enum Write {
    static let stroke: Double = 2.3
    static let lines: [[Double]] = [[7.5, 5, 19], [12, 5, 19], [16.5, 5, 13]]
  }

  enum Pencil {
    static let stroke: Double = 2.3
    static let line: [Double] = [3, 19.5, 16]
  }

  enum Voice {
    static let tracks: [Double] = [-12, 0, 12]
    static let length: Double = 32
    static let knob: Double = 4.4
    static let stroke: Double = 2.6
    static let trackOpacity: Double = 0.55
    static let from: [Double] = [8, -8, 4]
    static let to: [Double] = [-8, 8, -12]
    static let duration: Double = 1.6
    static let stagger: Double = 0.25
  }
}

struct WatchSymbol: View {
  let name: String
  let size: CGFloat
  let color: Color

  init(_ name: String, size: CGFloat, color: Color = WatchPalette.watchText) {
    self.name = name
    self.size = size
    self.color = color
  }

  var body: some View {
    Image(systemName: symbolName)
      .resizable()
      .scaledToFit()
      .frame(width: size, height: size)
      .foregroundStyle(color)
      .accessibilityHidden(true)
  }

  private var symbolName: String {
    switch name {
    case "play": return "play.fill"
    case "pause": return "pause.fill"
    case "chevronUp": return "chevron.up"
    case "lock": return "lock.fill"
    case "plus": return "plus"
    case "check": return "checkmark"
    case "mic": return "mic.fill"
    case "retry": return "arrow.clockwise"
    case "clock": return "clock"
    case "thought": return "ellipsis.bubble"
    case "pencil": return "pencil"
    default: return name
    }
  }
}

enum CheckingStyle: String, CaseIterable, Sendable {
  case blue, rainbow

  static let key = "checkingStyle"

  init(saved: Any?) {
    self = (saved as? String).flatMap(CheckingStyle.init(rawValue:)) ?? .blue
  }
}

struct DotColor: Equatable, Sendable {
  let red: Double
  let green: Double
  let blue: Double
}

enum CheckingDots {
  static let blue = DotColor(red: 0.192, green: 0.455, blue: 0.561)
  static let stripes = [
    DotColor(red: 0.922, green: 0.435, blue: 0.573),
    DotColor(red: 0.922, green: 0.737, blue: 0.729),
    DotColor(red: 0.965, green: 0.757, blue: 0.467),
    DotColor(red: 0.612, green: 0.812, blue: 0.847),
    DotColor(red: 0.192, green: 0.455, blue: 0.561),
    DotColor(red: 0.769, green: 0.655, blue: 0.906),
  ]

  static func color(style: CheckingStyle, height: Double, drift: Double) -> DotColor {
    guard style == .rainbow else { return blue }
    var position = (height - drift).truncatingRemainder(dividingBy: 1)
    if position < 0 { position += 1 }
    return stripes[min(stripes.count - 1, Int(position * Double(stripes.count)))]
  }
}

enum LastSeen {
  static func label(revision: Double?, now: Double) -> String? {
    guard let revision else { return nil }
    let minutes = Int(max(0, now - revision) / 60_000)
    if minutes < 1 { return "Last seen just now" }
    if minutes < 60 { return "Last seen \(minutes) min" }
    let hours = minutes / 60
    if hours < 24 { return "Last seen \(hours) h" }
    return "Last seen \(hours / 24) d"
  }
}

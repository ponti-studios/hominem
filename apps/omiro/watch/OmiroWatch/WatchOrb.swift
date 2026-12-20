import SwiftUI
import WatchDecision
import WatchLinkModel
import WatchPresentation

enum OrbCoreIcon: Equatable {
  case microphone, waveform, dots, retry, clock, pencil, think, write, voice, pause
}


struct OrbView: View {
  let look: OrbLook
  let size: CGFloat
  let completedSteps: Int
  let icon: OrbCoreIcon
  let isListening: Bool
  let sphere: Bool
  let animated: Bool

  private var k: CGFloat { size / WatchOrbMetrics.grid }
  private let segmentGap = WatchOrbMetrics.segmentGapDegrees / 360.0

  var body: some View {
    ZStack {
      Circle().fill(look.ring.opacity(WatchOrbMetrics.glowOpacity)).frame(
        width: 2 * WatchOrbMetrics.glowRadius * k, height: 2 * WatchOrbMetrics.glowRadius * k)

      ZStack {
        ForEach(0..<Int(WatchOrbMetrics.segments), id: \.self) { index in
          Circle()
            .trim(
              from: CGFloat(index) / WatchOrbMetrics.segments + segmentGap,
              to: CGFloat(index + 1) / WatchOrbMetrics.segments - segmentGap
            )
            .stroke(
              index < completedSteps || isListening
                ? look.ring.opacity(isListening ? 0.6 : 1) : WatchPalette.watchText.opacity(0.14),
              style: StrokeStyle(lineWidth: WatchOrbMetrics.ringWidth * k, lineCap: .round)
            )
            .rotationEffect(.degrees(-90))
            .frame(
              width: 2 * WatchOrbMetrics.ringRadius * k,
              height: 2 * WatchOrbMetrics.ringRadius * k
            )
            .animation(animated ? .easeOut(duration: 0.15) : nil, value: completedSteps)
        }
      }
      .breathing(isListening, animated: animated)

      if sphere {
        SphereDots(
          size: size, radius: WatchOrbMetrics.ringRadius / 1.18 * k, color: look.ring,
          animated: animated)
      } else {
        Circle()
          .stroke(
            look.ring.opacity(WatchOrbMetrics.rippleOpacity),
            lineWidth: WatchOrbMetrics.rippleWidth
          )
          .frame(
            width: 2 * WatchOrbMetrics.rippleRadius * k,
            height: 2 * WatchOrbMetrics.rippleRadius * k)

        Circle().fill(look.core).frame(
          width: 2 * WatchOrbMetrics.coreRadius * k, height: 2 * WatchOrbMetrics.coreRadius * k)

        OrbCore(icon: icon, scale: k, animated: animated).id(icon)
      }
    }
    .frame(width: size, height: size)
    .animation(animated ? .easeOut(duration: 0.15) : nil, value: look.core)
    .contentShape(Circle())
  }
}

struct Breathing: ViewModifier {
  let active: Bool
  let animated: Bool

  @State private var expanded = false

  func body(content: Content) -> some View {
    let on = active && animated && expanded
    content
      .scaleEffect(on ? 1.04 : 1)
      .opacity(on ? 0.35 : 1)
      .animation(
        active && animated ? .easeInOut(duration: 1.1).repeatForever(autoreverses: true) : nil,
        value: expanded
      )
      .onAppear { expanded = active && animated }
      .onChange(of: active) { _, isActive in expanded = isActive && animated }
      .onChange(of: animated) { _, isAnimated in expanded = active && isAnimated }
  }
}

extension View {
  func breathing(_ active: Bool, animated: Bool) -> some View {
    modifier(Breathing(active: active, animated: animated))
  }
}

struct SphereDots: View {
  let size: CGFloat
  let radius: CGFloat
  let color: Color
  let animated: Bool

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 24, paused: !animated)) { timeline in
      Canvas { context, canvas in
        let time = animated ? timeline.date.timeIntervalSinceReferenceDate : 0
        let spin = animated ? time * 0.6 : 0.6
        let unit = radius / 42
        for (index, point) in CheckingOrbView.points.enumerated() {
          let x = point.x * cos(spin) + point.z * sin(spin)
          let z = -point.x * sin(spin) + point.z * cos(spin)
          let depth = (z + 1) / 2
          var opacity = 0.25 + depth * 0.6
          if animated { opacity *= 0.55 + 0.45 * sin(time * 2.6 + Double(index) * 0.7) }
          let diameter = (0.7 + depth * 1.1) * 2 * unit
          let center = CGPoint(
            x: canvas.width / 2 + x * radius, y: canvas.height / 2 + point.y * radius)
          context.fill(
            Path(
              ellipseIn: CGRect(
                x: center.x - diameter / 2, y: center.y - diameter / 2, width: diameter,
                height: diameter)),
            with: .color(color.opacity(min(1, opacity))))
        }
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

struct OrbCore: View {
  let icon: OrbCoreIcon
  let scale: CGFloat
  let animated: Bool

  @State private var phase = false

  private func coreIcon(_ name: String) -> some View {
    WatchSymbol(name, size: WatchOrbMetrics.glyphSize * scale)
  }

  var body: some View {
    Group {
      switch icon {
      case .microphone: coreIcon("mic")
      case .retry: coreIcon("retry")
      case .clock: coreIcon("clock")
      case .pause: coreIcon("pause")
      case .waveform:
        HStack(spacing: WatchOrbMetrics.Waveform.gap * scale) {
          ForEach(Array(WatchOrbMetrics.Waveform.bars.enumerated()), id: \.offset) {
            index, height in
            Capsule()
              .frame(width: WatchOrbMetrics.Waveform.width * scale, height: height * scale)
              .scaleEffect(y: animated && phase ? 0.45 : 1)
              .opacity(animated && phase ? 0.65 : 1)
              .animation(
                animated
                  ? .easeInOut(duration: 0.5).repeatForever(autoreverses: true).delay(
                    index % 2 == 1 ? 0.15 : 0)
                  : nil,
                value: phase
              )
          }
        }
      case .pencil: PencilGlyph(scale: scale, animated: animated)
      case .think: ThinkGlyph(scale: scale, animated: animated)
      case .write: WriteGlyph(scale: scale, animated: animated)
      case .voice: VoiceGlyph(scale: scale, animated: animated)
      case .dots:
        HStack(spacing: WatchOrbMetrics.Dots.gap * scale) {
          ForEach(0..<3, id: \.self) { index in
            Circle()
              .frame(
                width: WatchOrbMetrics.Dots.size * scale,
                height: WatchOrbMetrics.Dots.size * scale
              )
              .opacity(animated && phase ? 0.35 : 1)
              .animation(
                animated
                  ? .easeInOut(duration: 0.6).repeatForever(autoreverses: true).delay(
                    Double(index) * 0.18)
                  : nil,
                value: phase
              )
          }
        }
      }
    }
    .foregroundStyle(WatchPalette.watchText)
    .onAppear { phase = animated }
    .onChange(of: animated) { _, isAnimated in phase = isAnimated }
    .accessibilityHidden(true)
  }
}

struct OrbPressStyle: ButtonStyle {
  let reduceMotion: Bool

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.96 : 1)
      .opacity(configuration.isPressed ? 0.92 : 1)
      .animation(reduceMotion ? nil : .easeOut(duration: 0.11), value: configuration.isPressed)
  }
}

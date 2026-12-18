import SwiftUI

// Swift: `Canvas` draws many shapes quickly in one pass, like a <canvas> element. `TimelineView`
// calls its closure for every frame, and `paused: true` stops the clock (used for Reduce Motion, so
// the dots hold still). The sphere is a "Fibonacci sphere": points spaced evenly by turning a
// golden angle for each one.
/// The orb shown while the Watch asks the phone what is happening: a slowly turning, shimmering
/// sphere of dots, blue or in the six flag stripes (docs/motion/watch-launch.html).
struct CheckingOrbView: View {
  let size: CGFloat
  let style: CheckingStyle
  let animated: Bool

  private static let count = 380
  static let points: [(x: Double, y: Double, z: Double)] = (0..<count).map { index in
    let y = 1 - Double(index) / Double(count - 1) * 2
    let ring = (1 - y * y).squareRoot()
    let angle = Double(index) * Double.pi * (3 - 5.0.squareRoot())
    return (cos(angle) * ring, y, sin(angle) * ring)
  }

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 24, paused: !animated)) { timeline in
      Canvas { context, canvas in
        // Held still for Reduce Motion: a fixed turn, no twinkle, no drift.
        let time = animated ? timeline.date.timeIntervalSinceReferenceDate : 0
        let spin = animated ? time * 0.6 : 0.6
        let drift = animated ? (time * 0.12).truncatingRemainder(dividingBy: 1) : 0
        let unit = canvas.width / 96
        let radius = 42 * unit
        for (index, point) in Self.points.enumerated() {
          let x = point.x * cos(spin) + point.z * sin(spin)
          let z = -point.x * sin(spin) + point.z * cos(spin)
          let depth = (z + 1) / 2
          var opacity = 0.25 + depth * 0.6
          if animated { opacity *= 0.55 + 0.45 * sin(time * 2.6 + Double(index) * 0.7) }
          let dot = CheckingDots.color(style: style, height: (point.y + 1) / 2, drift: drift)
          let diameter = (0.7 + depth * 1.1) * 2 * unit
          let center = CGPoint(
            x: canvas.width / 2 + x * radius, y: canvas.height / 2 + point.y * radius)
          context.fill(
            Path(
              ellipseIn: CGRect(
                x: center.x - diameter / 2, y: center.y - diameter / 2, width: diameter,
                height: diameter)),
            with: .color(
              Color(red: dot.red, green: dot.green, blue: dot.blue).opacity(min(1, opacity))))
        }
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

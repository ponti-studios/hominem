import SwiftUI
import WatchPresentation

// Swift: a generic view `StartingOrbView<Orb: View>` takes any view as its content, like a React
// component that takes `children`. `@ViewBuilder let orb: () -> Orb` is that content, written as a
// closure so the caller can use `if`/`else` inside it.
/// The moment after a tap while the microphone opens (docs/motion/watch-starting.html, option 2): the
/// idle orb gives way to a dim, slow teal sphere that warms to coral and speeds up, holds, and
/// contracts into the listening orb once the microphone is live. All the numbers come from
/// `StartingMotion`; this only draws them. With nothing starting it is just the orb.
struct StartingOrbView<Orb: View>: View {
  let size: CGFloat
  /// The tap has registered and the microphone is opening, and then the microphone is live.
  let preparing: Bool
  let listening: Bool
  let animated: Bool
  @ViewBuilder let orb: () -> Orb

  /// When the tap registered and when the microphone went live; nil when not.
  @State private var startedAt: Date?
  @State private var liveAt: Date?

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 24, paused: startedAt == nil || !animated)) {
      timeline in
      // Held still for Reduce Motion, so the clock is only read when something changes.
      let now = animated ? timeline.date : Date()
      let frame = StartingMotion.frame(
        sinceTap: startedAt.map { now.timeIntervalSince($0) },
        sinceLive: liveAt.map { now.timeIntervalSince($0) },
        reduceMotion: !animated)
      ZStack {
        orb()
          .opacity(frame.orbOpacity)
          .scaleEffect(frame.orbScale)
        if frame.sphereOpacity > 0 {
          sphere(frame, time: animated ? timeline.date.timeIntervalSinceReferenceDate : 0)
        }
      }
    }
    .frame(width: size, height: size)
    .onChange(of: preparing) { _, nowPreparing in
      if nowPreparing {
        startedAt = Date()
        liveAt = nil
      } else if listening {
        liveAt = Date()
      } else {
        // The microphone did not open: back to the ordinary orb and its error.
        startedAt = nil
        liveAt = nil
      }
    }
    // Once the sphere has contracted into the listening orb, nothing is starting any more.
    .task(id: liveAt) {
      guard liveAt != nil else { return }
      try? await Task.sleep(for: .seconds(StartingMotion.contractSeconds + 0.1))
      startedAt = nil
      liveAt = nil
    }
  }

  private func sphere(_ frame: StartingMotion.Frame, time: Double) -> some View {
    Canvas { context, canvas in
      let unit = canvas.width / 96
      let radius = 42 * unit * frame.sphereRadius
      let (sine, cosine) = (sin(frame.spin), cos(frame.spin))
      for (index, point) in CheckingOrbView.points.enumerated() {
        let x = point.x * cosine + point.z * sine
        let z = -point.x * sine + point.z * cosine
        let depth = (z + 1) / 2
        var opacity = 0.25 + depth * 0.6
        if animated { opacity *= 0.55 + 0.45 * sin(time * 2.6 + Double(index) * 0.7) }
        let diameter = (0.7 + depth * 1.1) * 2 * unit * frame.sphereRadius
        let center = CGPoint(
          x: canvas.width / 2 + x * radius, y: canvas.height / 2 + point.y * radius)
        context.fill(
          Path(
            ellipseIn: CGRect(
              x: center.x - diameter / 2, y: center.y - diameter / 2, width: diameter,
              height: diameter)),
          with: .color(
            Color(red: frame.color.red, green: frame.color.green, blue: frame.color.blue)
              .opacity(min(1, opacity) * frame.sphereOpacity)))
      }
    }
    .accessibilityHidden(true)
  }
}

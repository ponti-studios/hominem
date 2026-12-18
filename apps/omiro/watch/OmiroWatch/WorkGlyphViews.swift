import SwiftUI

// MARK: - Work glyphs

/// The animated symbols in the orb's core while Omiro works, timed like the iPhone's
/// (src/ui/primitives/WorkGlyphs.tsx) and the motion studies: a thought bubble while the model thinks, text
/// lines while it writes, a pencil while speech becomes words. They run from the clock, so every
/// glyph keeps its own rhythm; at 20 frames a second they are cheap on the Watch.
func eased(_ x: Double) -> Double { 0.5 - 0.5 * cos(Double.pi * min(max(x, 0), 1)) }

// Swift: `TimelineView(.animation(minimumInterval:))` re-renders its content on a timer (20 fps
// here). Glyphs that loop use the clock time to compute their pose each frame instead of using
// SwiftUI's built-in animation, so each glyph keeps its own rhythm. `Clock<Content: View>` is a
// generic view that takes a closure returning content: like a render-prop component in React.
struct Clock<Content: View>: View {
  let animated: Bool
  @ViewBuilder let content: (Double) -> Content

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 20, paused: !animated)) { context in
      content(animated ? context.date.timeIntervalSinceReferenceDate : 0)
    }
  }
}

struct ThinkGlyph: View {
  let scale: CGFloat
  let animated: Bool

  var body: some View {
    let size = WatchOrbMetrics.glyphSize * scale
    Clock(animated: animated) { time in
      let opacity: Double =
        animated ? 0.55 + 0.45 * (0.5 + 0.5 * sin(time * 2.4)) : 1
      return WatchSymbol("thought", size: size).opacity(opacity)
    }
  }
}

/// Mixer faders: three tracks whose knobs slide up and down, one after another, as the voice is mixed.
/// Timing comes from the shared catalog, as on the iPhone.
struct VoiceGlyph: View {
  let scale: CGFloat
  let animated: Bool

  /// Where a knob sits between its two stops (0 to 1): out over half the duration, back over the other half.
  private func progress(_ time: Double, track: Int) -> Double {
    guard animated else { return 0 }
    let move = WatchGlyphMetrics.Voice.self
    let local =
      ((time - Double(track) * move.stagger).truncatingRemainder(dividingBy: move.duration)
      + move.duration)
      .truncatingRemainder(dividingBy: move.duration)
    let half = move.duration / 2
    return local < half ? eased(local / half) : 1 - eased((local - half) / half)
  }

  var body: some View {
    let move = WatchGlyphMetrics.Voice.self
    let width = (move.tracks.max()! * 2 + move.knob * 2) * scale
    let height = (move.length + move.knob * 2) * scale
    Clock(animated: animated) { time in
      ZStack {
        ForEach(Array(move.tracks.enumerated()), id: \.offset) { index, x in
          let from = move.from[index]
          let to = move.to[index]
          let offset = from + (to - from) * progress(time, track: index)
          Capsule()
            .opacity(move.trackOpacity)
            .frame(width: move.stroke * scale, height: move.length * scale)
            .offset(x: x * scale)
          Circle()
            .frame(width: move.knob * 2 * scale, height: move.knob * 2 * scale)
            .offset(x: x * scale, y: offset * scale)
        }
      }
      .frame(width: width, height: height)
    }
  }
}

struct WriteGlyph: View {
  let scale: CGFloat
  let animated: Bool

  /// Each line draws in, holds, then clears; the next line starts 0.45 seconds later.
  private func progress(_ time: Double, line: Int) -> Double {
    guard animated else { return 1 }
    let period = 2.4
    let local = ((time - Double(line) * 0.45).truncatingRemainder(dividingBy: period) + period)
      .truncatingRemainder(dividingBy: period)
    if local < 0.84 { return eased(local / 0.84) }
    if local < 2.04 { return 1 }
    return 1 - eased((local - 2.04) / 0.36)
  }

  var body: some View {
    let size = WatchOrbMetrics.glyphSize * scale
    let unit = size / WatchOrbMetrics.glyphGrid
    let height = WatchGlyphMetrics.Write.stroke * unit
    Clock(animated: animated) { time in
      ZStack(alignment: .topLeading) {
        ForEach(Array(WatchGlyphMetrics.Write.lines.enumerated()), id: \.offset) { line, row in
          Capsule()
            .frame(width: (row[2] - row[1]) * unit, height: height)
            .scaleEffect(x: max(progress(time, line: line), 0.001), anchor: .leading)
            .offset(x: row[1] * unit, y: row[0] * unit - height / 2)
        }
      }
      .frame(width: size, height: size, alignment: .topLeading)
    }
  }
}

struct PencilGlyph: View {
  let scale: CGFloat
  let animated: Bool

  private func progress(_ time: Double) -> Double {
    guard animated else { return 1 }
    let period = 2.0
    let local = (time.truncatingRemainder(dividingBy: period) + period).truncatingRemainder(
      dividingBy: period)
    if local < 1.1 { return eased(local / 1.1) }
    if local < 1.8 { return 1 }
    return 1 - eased((local - 1.8) / 0.2)
  }

  var body: some View {
    let size = WatchOrbMetrics.glyphSize * scale
    let unit = size / WatchOrbMetrics.glyphGrid
    let line = WatchGlyphMetrics.Pencil.line
    let run = (line[2] - line[0]) * unit
    let height = WatchGlyphMetrics.Pencil.stroke * unit
    Clock(animated: animated) { time in
      let value = progress(time)
      ZStack(alignment: .topLeading) {
        Capsule()
          .frame(width: run, height: height)
          .scaleEffect(x: max(value, 0.001), anchor: .leading)
          .offset(x: line[0] * unit, y: line[1] * unit - height / 2)
        WatchSymbol("pencil", size: size)
          .offset(x: run * value)
      }
      .frame(width: size, height: size, alignment: .topLeading)
    }
  }
}

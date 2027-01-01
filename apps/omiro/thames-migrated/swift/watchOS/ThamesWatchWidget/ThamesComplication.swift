import SwiftUI
import WidgetKit

// WIDGET KIT. A watch face complication is a widget. WidgetKit asks a `TimelineProvider` for
// "entries" (what to show at which time). This complication never changes, so it has one entry
// and the policy `.never` (do not refresh). Swift: `.now` is shorthand for `Date.now`.
private struct ThamesEntry: TimelineEntry {
  let date: Date
}

private struct ThamesProvider: TimelineProvider {
  func placeholder(in context: Context) -> ThamesEntry {
    ThamesEntry(date: .now)
  }

  func getSnapshot(in context: Context, completion: @escaping (ThamesEntry) -> Void) {
    completion(ThamesEntry(date: .now))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ThamesEntry>) -> Void) {
    completion(Timeline(entries: [ThamesEntry(date: .now)], policy: .never))
  }
}

private struct ThamesComplication: Widget {
  let kind = "ThamesComplication"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: ThamesProvider()) { _ in
      ThamesComplicationView()
        // watchOS 10 and later replace a widget that has no background view with an error glyph.
        .containerBackground(for: .widget) { Color.clear }
        // Only opens the app: the app ignores this link, so a tap never starts a recording or changes
        // its state. (A complication with no link at all may not open anything on the Watch.)
        .widgetURL(URL(string: "thames-watch://open"))
    }
    .configurationDisplayName("Thames")
    .description("Opens Thames.")
    .supportedFamilies(complicationFamilies)
  }
}

/// The slots this complication can go in. The corner slot exists only on the Watch, and this file also
/// compiles for the iPhone's controls extension, which has no corner.
private var complicationFamilies: [WidgetFamily] {
  #if os(watchOS)
    [.accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular]
  #else
    [.accessoryCircular, .accessoryInline, .accessoryRectangular]
  #endif
}

// Swift: `@Environment(\.widgetFamily)` tells the view which slot shape it is drawn in. The
// `switch family` returns a different layout for each (inline text, corner, rectangle, circle).
// `.widgetAccentable()` lets the watch face tint the glyph with the user's accent colour.
/// Complications are drawn in a single tint, so they use ThamesGlyphSymbol, a custom symbol of the
/// monogram. A plain PNG image set shows as a missing image in complications (as in Control Center),
/// and the full-colour app icon is an opaque tile that watchOS flattens into a solid blob.
private struct ThamesComplicationView: View {
  @Environment(\.widgetFamily) private var family

  /// Margin between the glyph and the edge of a round or corner slot.
  private let margin: CGFloat = 11

  /// The corner slot is tighter, so its glyph gets half the margin.
  private let cornerMargin: CGFloat = 5.5

  var body: some View {
    switch family {
    case .accessoryInline:
      Label("Thames", image: "ThamesGlyphSymbol")
    #if os(watchOS)
      case .accessoryCorner:
        Image("ThamesGlyphSymbol")
          .resizable()
          .scaledToFit()
          .padding(cornerMargin)
          .widgetAccentable()
          .widgetLabel { Text("Thames") }
    #endif
    case .accessoryRectangular:
      HStack(spacing: 8) {
        Image("ThamesGlyphSymbol")
          .resizable()
          .scaledToFit()
          .frame(width: 28, height: 28)
          .widgetAccentable()
        Text("Thames").font(.headline)
      }
    default:
      Image("ThamesGlyphSymbol")
        .resizable()
        .scaledToFit()
        .padding(margin)
        .widgetAccentable()
    }
  }
}

@main
struct ThamesWidgetBundle: WidgetBundle {
  var body: some Widget {
    ThamesComplication()
  }
}

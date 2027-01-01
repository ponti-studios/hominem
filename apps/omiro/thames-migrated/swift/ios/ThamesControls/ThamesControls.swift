import AppIntents
import SwiftUI
import WidgetKit

// Swift: this is a WIDGET EXTENSION, a separate mini-app target that lives in Control Center. It
// is SwiftUI: `var body: some ControlWidgetConfiguration` is the render function. The tapped
// button runs `OpenURLIntent`, which opens `thames://talk` in the main app.
/// A Control Center, Lock Screen and Action Button control that opens Thames and starts
/// listening. It opens `thames://talk`, which the app turns into a start request.
@available(iOS 18.0, *)
struct TalkControl: ControlWidget {
  static let kind = "io.ponti.thames.controls.talk"

  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: Self.kind) {
      ControlWidgetButton(action: OpenURLIntent(URL(string: "thames://talk")!)) {
        // Controls draw their label as a symbol, so this is a custom symbol (ThamesGlyphSymbol.symbolset);
        // a plain PNG image set shows as a question mark here.
        Label("Talk to Thames", image: "ThamesGlyphSymbol")
      }
    }
    .displayName("Talk to Thames")
    .description("Opens Thames and starts listening.")
  }
}

// Swift: `@main` marks this extension's entry point; a `WidgetBundle` lists the widgets it offers.
// `if #available(iOS 18.0, *)` is a runtime OS version check.
@main
struct ThamesControlsBundle: WidgetBundle {
  var body: some Widget {
    if #available(iOS 18.0, *) {
      TalkControl()
    }
  }
}

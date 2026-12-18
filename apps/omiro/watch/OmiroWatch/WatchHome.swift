import SwiftUI
import WatchDecision
import WatchLinkModel
import WatchRuntime

// SWIFTUI CRASH COURSE (read this once, then the rest of the file makes sense)
//   - A `View` is a struct with a `body` property that describes the UI for the current state.
//     SwiftUI calls `body` again whenever state it reads changes, like a React render.
//   - Layout containers: `VStack` (column), `HStack` (row), `ZStack` (layers), `Spacer` (flex-grow).
//   - Modifiers are chained methods that wrap a view: `.padding(8).background(...).frame(...)`.
//     Each returns a NEW view, so ORDER MATTERS (padding then background differs from the reverse).
//   - `Text`, `Button`, `Circle`, `Capsule` are built-in views. `ForEach` repeats a view per item.
//   - State: `@State` is private local state (like useState); `@ObservedObject` watches an external
//     object (like a store subscription); `@Environment` reads a system value (like useContext).
//   - `$name` passes a two-way Binding to a property (see `$showingConversations`).
// This view only draws. Every decision lives in `WatchModel` / `WatchCore` (thames-core).
/// The Ripple Watch design: one orb is the button, its ring is the five-step
/// journey of a turn, and a one-word title sits centered beneath it. State and
/// decision-making stay in thames-core's WatchModel; this view renders it.
struct WatchHome: View {
  // Swift: `@ObservedObject` re-renders this view when any `@Published` property of `controller`
  // changes. The model is created once in OmiroWatchApp (`@StateObject`) and passed in.
  @ObservedObject var controller: WatchModel
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  /// The Cancel pill stays for a moment after a cancel, to say "Cancelled", then gives way to the switcher.
  @State private var cancelled = false
  // Swift: `@AppStorage` reads a UserDefaults key and redraws when it changes. The phone's Settings
  // sends the choice in the WatchConnectivity context, and `SessionLink` saves it under this key.
  @AppStorage(CheckingStyle.key) private var checkingStyleName = CheckingStyle.blue.rawValue

  // Swift: `Animation?` is optional: `nil` means "no animation" (used for Reduce Motion). A
  // computed property (`var x: T { ... }`) is evaluated each time it is read.
  /// Motion values were tuned on device against the studies in docs/motion. Reduce Motion
  /// swaps every animation for an instant change, as the prototype's
  /// prefers-reduced-motion rule does.
  private var stateMotion: Animation? { reduceMotion ? nil : .easeOut(duration: 0.16) }

  private var look: OrbLook {
    OrbLook(
      state: controller.state, calm: controller.waitsForService,
      paused: controller.status.playbackPaused)
  }

  /// Number of completed stages in the submitted-turn journey.
  private var completedSteps: Int {
    switch controller.state {
    case .idle:
      return controller.waitsForService && controller.status.queuedTurns > 0 ? 1 : 0
    case .listening, .error:
      return 0
    case .speaking:
      return 5
    case .thinking:
      return WatchOrbMetrics.steps(for: controller.status.processingPhase)
    }
  }

  /// Like the phone: the sphere when at rest (ready, nothing waiting) and while listening.
  private var showsSphere: Bool {
    if controller.isPreparingToListen { return false }
    switch controller.state {
    case .listening: return true
    case .idle: return !controller.waitsForService && controller.status.queuedTurns == 0
    default: return false
    }
  }

  private var coreIcon: OrbCoreIcon {
    if controller.isPreparingToListen { return .dots }
    switch controller.state {
    case .idle: return controller.status.queuedTurns > 0 ? .clock : .microphone
    case .listening: return .waveform
    case .speaking: return controller.status.playbackPaused ? .pause : .waveform
    case .thinking:
      switch controller.status.processingPhase {
      case .transcribing: return .pencil
      case .thinking: return .think
      case .responding: return .write
      case .synthesizing: return .voice
      case .idle, .stopping, .playing: return .dots
      }
    case .error:
      return controller.status.errorKind == .delivery && controller.canRetryDelivery
        ? .retry : .microphone
    }
  }

  /// A line under the title only when something needs saying: a notice (such as "Couldn't reach
  /// iPhone") or an error's explanation. Every other state is told by the orb and one word.
  private var aside: String? {
    if let notice = controller.notice { return notice }
    if controller.core.launchCheck == .unconfirmed {
      return LastSeen.label(
        revision: controller.status.revision, now: Date().timeIntervalSince1970 * 1000)
    }
    if controller.state == .error && controller.status.errorKind != .delivery {
      return controller.errorLine
    }
    return nil
  }

  /// The orb is the only control, so its label states the action it performs.
  private var actionTitle: String {
    if controller.isPreparingToListen { return "Starting microphone" }
    switch controller.state {
    case .idle: return "Start talking"
    case .listening: return "Stop and send"
    case .thinking, .speaking: return "Interrupt"
    case .error:
      return controller.status.errorKind == .delivery && controller.canRetryDelivery
        ? "Retry send"
        : "Try again"
    }
  }

  private var connectionColor: Color {
    // No service on the phone is not the same as no link to it.
    if controller.status.offline && controller.linkState == .connected {
      return WatchStatusColors.waiting
    }
    switch controller.linkState {
    case .connected: return WatchStatusColors.connected
    case .connecting, .waiting: return WatchStatusColors.waiting
    case .failed: return WatchStatusColors.failed
    case .unavailable: return WatchStatusColors.unavailable
    }
  }

  @State private var showingConversations = false

  // Swift: `body` returns `some View`, one root view. `GeometryReader { proxy in ... }` gives the
  // available size (like measuring a container). `let orbSize = ...` inside is allowed because
  // `body` is a `@ViewBuilder`: a closure where each line is a view or a plain statement.
  // `if`/`else` inside builds different views conditionally, like JSX ternaries.
  // The long chain after the closing brace (`.padding`, `.background`, `.overlay`, `.sheet`,
  // `.onChange`, `.animation`) are modifiers on the whole screen. `.sheet(isPresented: $flag)` shows
  // a modal while the Bool binding is true. `.animation(motion, value: x)` animates whenever `x` changes.
  var body: some View {
    GeometryReader { proxy in
      // Sized for the Ripple layout plus the conversation pill beneath it.
      let orbSize = min(proxy.size.width * 0.52, proxy.size.height * 0.42)
      VStack(spacing: 0) {
        connectionDot
          .padding(.top, proxy.size.height * 0.06)

        // The orb and its one-word title sit centred together between the dot and the pill.
        Spacer(minLength: 6)

        Button(action: { controller.tap() }) {
          // Swift: a ZStack with an `if` swaps one view for the other, and `.transition(.opacity)`
          // makes them cross-fade (the animation is attached to the whole screen below).
          ZStack {
            if controller.core.isChecking {
              CheckingOrbView(
                size: orbSize, style: CheckingStyle(saved: checkingStyleName),
                animated: !reduceMotion
              )
              .transition(.opacity)
            } else {
              StartingOrbView(
                size: orbSize, preparing: controller.isPreparingToListen,
                listening: controller.state == .listening, animated: !reduceMotion
              ) {
                OrbView(
                  look: look,
                  size: orbSize,
                  completedSteps: completedSteps,
                  icon: coreIcon,
                  isListening: controller.state == .listening,
                  sphere: showsSphere,
                  animated: !reduceMotion
                )
              }
              // The phone did not answer, so this is the last state it told the Watch, not news.
              .saturation(controller.core.launchCheck == .unconfirmed ? 0.3 : 1)
              .opacity(controller.core.launchCheck == .unconfirmed ? 0.8 : 1)
              .transition(.opacity)
            }
          }
        }
        .buttonStyle(OrbPressStyle(reduceMotion: reduceMotion))
        .disabled(controller.isPreparingToListen)
        .accessibilityLabel(actionTitle)
        .accessibilityValue(controller.state == .thinking ? "Step \(completedSteps) of 5" : "")

        // The aside hangs below the title without taking space, so the orb and title stay centred.
        title
          .padding(.top, 8)
          .overlay(alignment: .top) {
            if let aside {
              Text(aside)
                .font(.system(size: 12.5, weight: .medium))
                .foregroundStyle(
                  controller.state == .error || controller.notice != nil
                    ? look.ring : WatchPalette.watchHint
                )
                .multilineTextAlignment(.center)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .frame(width: proxy.size.width - 20)
                .offset(y: 36)
                .contentTransition(reduceMotion ? .identity : .opacity)
            }
          }

        Spacer(minLength: 6)

        Group {
          if controller.isRecording || cancelled {
            cancelPill
              .transition(slide)
          } else if controller.core.launchCheck != .confirmed {
            // A saved conversation name could be out of date until the phone has answered.
            Color.clear.frame(height: 30)
          } else if controller.state == .speaking {
            pauseButton
          } else {
            conversationPill
              .transition(slide)
          }
        }
        .padding(.bottom, 10)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .padding(.horizontal, 10)
    .ignoresSafeArea(.container, edges: [.top, .bottom])
    .background(look.tint.ignoresSafeArea())
    .overlay {
      if let change = controller.conversationChange {
        ConversationChangeBanner(change: change)
          .transition(reduceMotion ? .identity : .opacity)
      }
    }
    .sheet(isPresented: $showingConversations) {
      ConversationSwitcher(controller: controller, close: { showingConversations = false })
    }
    .onChange(of: controller.canSwitchConversation) { _, canSwitch in
      if !canSwitch { showingConversations = false }
    }
    .animation(checkMotion, value: controller.core.launchCheck)
    .animation(stateMotion, value: controller.state)
    .animation(stateMotion, value: controller.status.processingPhase)
    .animation(stateMotion, value: controller.deliveryState)
    .animation(stateMotion, value: controller.conversationChange)
    .animation(slideMotion, value: cancelled)
    .animation(slideMotion, value: controller.isRecording)
    .onChange(of: controller.isRecording) { _, recording in
      if recording { cancelled = false }
    }
  }

  /// The dots fade into the real orb over 0.35 s (docs/motion/watch-launch.html).
  private var checkMotion: Animation? { reduceMotion ? nil : .easeInOut(duration: 0.35) }
  private var slideMotion: Animation? { reduceMotion ? nil : .easeInOut(duration: 0.28) }
  private var slide: AnyTransition {
    reduceMotion ? .identity : .move(edge: .bottom).combined(with: .opacity)
  }

  // Swift: `some View` as a return type means "a view whose exact type I don't spell out".
  // `Button { action } label: { content }` takes an action closure and a label closure.
  // `Task { try? await Task.sleep(for: .seconds(1.1)); cancelled = false }` is a delayed state change.
  /// Cancel while recording. Tapping it deletes the clip; the X turns into a check, the pill says
  /// "Cancelled", then it slides away and the conversation switcher slides in.
  private var cancelPill: some View {
    Button {
      guard !cancelled else { return }
      controller.cancelRecording()
      cancelled = true
      Task {
        try? await Task.sleep(for: .seconds(1.1))
        cancelled = false
      }
    } label: {
      HStack(spacing: 6) {
        CancelGlyph(done: cancelled, animated: !reduceMotion)
        Text(cancelled ? "Cancelled" : "Cancel")
          .font(.system(size: 11.5, weight: .semibold))
      }
      .foregroundStyle(cancelled ? WatchPalette.textAccent : WatchPalette.watchText)
      .padding(.horizontal, 14)
      .frame(height: 30)
      .background(
        cancelled ? WatchPalette.watchAction.opacity(0.4) : WatchPalette.secondary, in: Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(cancelled ? "Cancelled" : "Cancel recording")
  }

  /// Pauses or resumes the phone's spoken reply, for when someone starts talking to you.
  private var pauseButton: some View {
    let paused = controller.status.playbackPaused
    return Button {
      controller.togglePause()
    } label: {
      HStack(spacing: 6) {
        WatchSymbol(paused ? "play" : "pause", size: 15, color: WatchPalette.watchText)
        Text(paused ? "Resume" : "Pause")
          .font(.system(size: 11.5, weight: .semibold))
      }
      .foregroundStyle(WatchPalette.watchText)
      .padding(.horizontal, 14)
      .frame(height: 30)
      .background(WatchPalette.watchText.opacity(0.09), in: Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(paused ? "Resume playback" : "Pause playback")
  }

  // Swift: `@ViewBuilder` lets a computed property contain `if` statements that may produce no view.
  /// The current conversation, which opens the list. It is locked mid-turn so a
  /// stray tap cannot interrupt a reply.
  @ViewBuilder
  private var conversationPill: some View {
    if let conversation = controller.activeConversation {
      let canSwitch = controller.canSwitchConversation
      Button {
        showingConversations = true
      } label: {
        HStack(spacing: 6) {
          Text(conversation.title)
            .font(.system(size: 11.5, weight: .semibold))
            .lineLimit(1)
            .truncationMode(.tail)
          WatchSymbol(canSwitch ? "chevronUp" : "lock", size: 13, color: WatchPalette.watchText)
        }
        .foregroundStyle(WatchPalette.watchText)
        .padding(.horizontal, 12)
        .frame(height: 30)
        .frame(maxWidth: 150)
        .background(WatchPalette.watchText.opacity(0.09), in: Capsule())
        .opacity(canSwitch ? 1 : 0.5)
      }
      .buttonStyle(.plain)
      .disabled(!canSwitch)
      .accessibilityLabel("Conversation: \(conversation.title)")
      .accessibilityHint(canSwitch ? "Opens your conversations." : "Available between turns.")
    }
  }

  private var title: some View {
    Text(controller.status.errorKind == .delivery ? "Not sent" : controller.title)
      .font(.system(size: 22, weight: .bold, design: .rounded))
      .tracking(-0.4)
      .foregroundStyle(WatchPalette.watchText)
      // The line keeps its height while it is empty (nothing is said while the microphone opens).
      .lineLimit(1, reservesSpace: true)
      .minimumScaleFactor(0.7)
      .contentTransition(reduceMotion ? .identity : .opacity)
      .accessibilityAddTraits(.updatesFrequently)
  }

  private var connectionDot: some View {
    Circle()
      .fill(connectionColor)
      .frame(width: 7, height: 7)
      .accessibilityLabel("Phone connection: \(controller.linkState.label)")
  }
}

// MARK: - Look

private enum OrbCoreIcon: Equatable {
  case microphone, waveform, dots, retry, clock, pencil, think, write, voice, pause
}

// MARK: - Orb

// Swift: the orb is built from layers in a `ZStack`: a glow circle, five ring segments drawn with
// `.trim(from:to:)` (a way to draw only part of a circle), a ripple, the core and the glyph.
// `ForEach(0..<n, id: \.self)` repeats a view for each index; `id: \.self` says each item is its
// own identity. The numbers come from the shared catalog (`WatchOrbMetrics`), generated from
// shapes/shapes.json so the phone and Watch draw the same orb.
/// Geometry is authored against a 132-point orb and scaled, so the sketch's
/// proportions hold on every Watch size.
private struct OrbView: View {
  let look: OrbLook
  let size: CGFloat
  let completedSteps: Int
  let icon: OrbCoreIcon
  let isListening: Bool
  /// Idle and listening show the dot sphere in place of the core and its glyph.
  let sphere: Bool
  let animated: Bool

  private var k: CGFloat { size / WatchOrbMetrics.grid }
  private let segmentGap = WatchOrbMetrics.segmentGapDegrees / 360.0

  var body: some View {
    ZStack {
      Circle().fill(look.ring.opacity(WatchOrbMetrics.glowOpacity)).frame(
        width: 2 * WatchOrbMetrics.glowRadius * k, height: 2 * WatchOrbMetrics.glowRadius * k)

      // While listening, the ring itself breathes in the state's colour (all five segments).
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
        // Idle and listening are the sphere, as on the phone: no core, no glyph, no second ring.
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

        // Keyed by icon so each glyph starts its loop from a fresh state.
        OrbCore(icon: icon, scale: k, animated: animated).id(icon)
      }
    }
    .frame(width: size, height: size)
    .animation(animated ? .easeOut(duration: 0.15) : nil, value: look.core)
    .contentShape(Circle())
  }
}

// Swift: the "breathing" is a state flip (`expanded`) plus `.animation(... .repeatForever(autoreverses: true))`.
// You never write an animation loop: change a value, and SwiftUI interpolates. `.onAppear`
// runs when the view appears, like a mount effect.
/// The ring breathes while the microphone is open: it swells a little and fades, then comes back.
private struct Breathing: ViewModifier {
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
  fileprivate func breathing(_ active: Bool, animated: Bool) -> some View {
    modifier(Breathing(active: active, animated: animated))
  }
}

/// The dot sphere inside the ring, the same dots the Checking and Starting orbs turn. It drifts slowly
/// and holds still for Reduce Motion.
private struct SphereDots: View {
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

/// The glyph in the orb's core. The waveform and dots loop while visible; the
/// timing matches the iPhone orb's waveform in src/ui/orb/Orb.tsx.
private struct OrbCore: View {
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

// Swift: a `ButtonStyle` customizes how any button looks while pressed; `makeBody` receives the
// button's label and whether it is pressed.
private struct OrbPressStyle: ButtonStyle {
  let reduceMotion: Bool

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.96 : 1)
      .opacity(configuration.isPressed ? 0.92 : 1)
      .animation(reduceMotion ? nil : .easeOut(duration: 0.11), value: configuration.isPressed)
  }
}

// MARK: - Conversations

// Swift: `NavigationStack` + `ScrollView` is a page with a title bar. `ForEach(controller.recentConversations)`
// works without `id:` because `WatchConversation` is `Identifiable`.
/// The list behind the pill: start a new conversation or return to a recent one.
private struct ConversationSwitcher: View {
  @ObservedObject var controller: WatchModel
  let close: () -> Void

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(spacing: 6) {
          Button {
            close()
            controller.startNewConversation()
          } label: {
            HStack(spacing: 9) {
              WatchSymbol("plus", size: 20, color: WatchPalette.primaryForeground)
              Text("New conversation").font(.system(size: 14, weight: .bold))
              Spacer(minLength: 0)
            }
            .foregroundStyle(WatchPalette.primaryForeground)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(
              WatchPalette.watchAction, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
          }
          .buttonStyle(.plain)

          ForEach(controller.recentConversations) { conversation in
            row(conversation)
          }
        }
      }
      .navigationTitle("Conversations")
    }
  }

  private func row(_ conversation: WatchConversation) -> some View {
    let isActive = conversation.id == controller.activeConversation?.id
    return Button {
      close()
      controller.switchConversation(to: conversation.id)
    } label: {
      HStack(spacing: 8) {
        VStack(alignment: .leading, spacing: 1) {
          Text(conversation.title)
            .font(.system(size: 13, weight: .semibold))
            .lineLimit(2)
            .multilineTextAlignment(.leading)
          if let when = Self.when(conversation.updatedAt) {
            Text(when).font(.system(size: 10.5)).foregroundStyle(WatchPalette.watchMeta)
          }
        }
        Spacer(minLength: 0)
        if isActive {
          WatchSymbol("check", size: 17, color: WatchPalette.textAccent)
        }
      }
      .foregroundStyle(WatchPalette.watchText)
      .padding(.horizontal, 12)
      .padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .background(
        RoundedRectangle(cornerRadius: 15, style: .continuous)
          .fill(isActive ? WatchPalette.accent : WatchPalette.watchText.opacity(0.07))
      )
      .overlay(
        RoundedRectangle(cornerRadius: 15, style: .continuous)
          .stroke(WatchPalette.textAccent.opacity(isActive ? 0.33 : 0), lineWidth: 1)
      )
    }
    .buttonStyle(.plain)
    .accessibilityLabel(conversation.title)
    .accessibilityValue(isActive ? "Current conversation" : "")
  }

  /// The time for today, a weekday within the week, otherwise a short date.
  private static func when(_ milliseconds: Double?, now: Date = Date()) -> String? {
    guard let milliseconds else { return nil }
    let date = Date(timeIntervalSince1970: milliseconds / 1000)
    let calendar = Calendar.current
    if calendar.isDate(date, inSameDayAs: now) {
      return date.formatted(date: .omitted, time: .shortened)
    }
    if let days = calendar.dateComponents(
      [.day], from: calendar.startOfDay(for: date), to: calendar.startOfDay(for: now)
    ).day, days < 7 {
      return date.formatted(.dateTime.weekday(.abbreviated))
    }
    return date.formatted(.dateTime.month(.abbreviated).day())
  }
}

/// A moment of confirmation after the phone changes conversation.
private struct ConversationChangeBanner: View {
  let change: ConversationChange

  var body: some View {
    VStack(spacing: 10) {
      WatchSymbol("check", size: 38, color: WatchPalette.primaryForeground)
        .frame(width: 60, height: 60)
        .background(WatchPalette.watchAction, in: Circle())
      Text(change.isNew ? "New conversation" : "Switched")
        .font(.system(size: 19, weight: .bold, design: .rounded))
        .foregroundStyle(WatchPalette.watchText)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
      if !change.isNew {
        Text(change.title)
          .font(.system(size: 14, design: .serif).italic())
          .foregroundStyle(WatchPalette.watchSoft)
          .multilineTextAlignment(.center)
          .lineLimit(3)
          .padding(.horizontal, 12)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(WatchOrbColors.speaking.tint.ignoresSafeArea())
    .accessibilityElement(children: .combine)
    .accessibilityLabel(change.isNew ? "New conversation started" : "Switched to \(change.title)")
  }
}

// Swift: `Path { p in p.move(to:); p.addLine(to:) }` draws vector lines like SVG path commands.
// `.trim(from: 0, to: done ? 1 : 0)` animates a line "drawing itself" — the X turns into a check.
/// The X on the Cancel pill. When the recording is cancelled it fades out as a check draws itself.
private struct CancelGlyph: View {
  let done: Bool
  let animated: Bool

  var body: some View {
    ZStack {
      Path { p in
        p.move(to: CGPoint(x: 3, y: 3))
        p.addLine(to: CGPoint(x: 11, y: 11))
        p.move(to: CGPoint(x: 11, y: 3))
        p.addLine(to: CGPoint(x: 3, y: 11))
      }
      .stroke(style: StrokeStyle(lineWidth: 1.8, lineCap: .round))
      .opacity(done ? 0 : 1)
      Path { p in
        p.move(to: CGPoint(x: 2.5, y: 7.5))
        p.addLine(to: CGPoint(x: 5.8, y: 10.8))
        p.addLine(to: CGPoint(x: 11.8, y: 3.4))
      }
      .trim(from: 0, to: done ? 1 : 0)
      .stroke(style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
    }
    .frame(width: 14, height: 14)
    .animation(animated ? .easeOut(duration: 0.3) : nil, value: done)
  }
}

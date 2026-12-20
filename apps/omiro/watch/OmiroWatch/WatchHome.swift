import SwiftUI
import WatchDecision
import WatchLinkModel
import WatchRuntime

struct WatchHome: View {
  @ObservedObject var controller: WatchModel
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var cancelled = false
  @AppStorage(CheckingStyle.key) private var checkingStyleName = CheckingStyle.blue.rawValue

  private var stateMotion: Animation? { reduceMotion ? nil : .easeOut(duration: 0.16) }

  private var look: OrbLook {
    OrbLook(
      state: controller.state, calm: controller.waitsForService,
      paused: controller.status.playbackPaused)
  }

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

  var body: some View {
    GeometryReader { proxy in
      let orbSize = min(proxy.size.width * 0.52, proxy.size.height * 0.42)
      VStack(spacing: 0) {
        connectionDot
          .padding(.top, proxy.size.height * 0.06)

        Spacer(minLength: 6)

        Button(action: { controller.tap() }) {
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

  private var checkMotion: Animation? { reduceMotion ? nil : .easeInOut(duration: 0.35) }
  private var slideMotion: Animation? { reduceMotion ? nil : .easeInOut(duration: 0.28) }
  private var slide: AnyTransition {
    reduceMotion ? .identity : .move(edge: .bottom).combined(with: .opacity)
  }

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

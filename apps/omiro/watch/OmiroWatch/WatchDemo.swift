import Foundation
import WatchLinkModel
import WatchRuntime

/// Launch-argument demo states for screenshots. Debug builds only.
#if DEBUG
  @MainActor
  func seedDemo(_ model: WatchModel) {
    let arguments = ProcessInfo.processInfo.arguments
    var status = model.status
    if arguments.contains("-OmiroDemoConversations") {
      let now = Date().timeIntervalSince1970 * 1000
      status.activeConversation = WatchConversation(
        id: "demo-1", title: "Planning the week", updatedAt: now)
      status.recentConversations = [
        WatchConversation(id: "demo-1", title: "Planning the week", updatedAt: now),
        WatchConversation(
          id: "demo-2", title: "River tides and the moon", updatedAt: now - 5 * 3_600_000),
        WatchConversation(
          id: "demo-3",
          title: "A long title to check truncation in the conversation switcher",
          updatedAt: now - 2 * 86_400_000),
      ]
      model.showDemo(status)
    }
    if let flag = arguments.firstIndex(of: "-OmiroDemoState"), flag + 1 < arguments.count {
      status.phoneLinkState = .connected
      switch arguments[flag + 1] {
      case "listening": status.conversationState = .listening
      case "thinking":
        status.conversationState = .thinking
        status.processingPhase = .responding
      case "transcribing":
        status.conversationState = .thinking
        status.processingPhase = .transcribing
      case "modelthinking":
        status.conversationState = .thinking
        status.processingPhase = .thinking
      case "speaking":
        status.conversationState = .speaking
        status.processingPhase = .playing
      case "voicing":
        status.conversationState = .thinking
        status.processingPhase = .synthesizing
      case "paused":
        status.conversationState = .speaking
        status.processingPhase = .playing
        status.playbackPaused = true
      default: break
      }
      model.showDemo(status)
    }
  }
#endif

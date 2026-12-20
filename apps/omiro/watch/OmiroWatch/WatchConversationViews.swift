import SwiftUI
import WatchDecision
import WatchLinkModel
import WatchRuntime

struct ConversationSwitcher: View {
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

struct ConversationChangeBanner: View {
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

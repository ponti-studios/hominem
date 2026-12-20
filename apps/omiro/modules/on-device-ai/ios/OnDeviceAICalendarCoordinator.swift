import EventKit
import EventKitUI
import Foundation
import UIKit

@MainActor
final class OnDeviceAICalendarCoordinator: NSObject, @preconcurrency EKEventEditViewDelegate {
  static let shared = OnDeviceAICalendarCoordinator()

  private let store = calendarStore
  private var editorContinuation: CheckedContinuation<String, Never>?
  private var presentationToken: UUID?
  private var presentedToken: UUID?
  private static let editorPresentationGraceNanoseconds: UInt64 = 5_000_000_000

  func summaries(startDate: String, endDate: String) throws -> [CalendarEventSummaryRecord] {
    try requireCalendarAccess()
    let range = try calendarRange(startDate: startDate, endDate: endDate)
    let predicate = store.predicateForEvents(withStart: range.start, end: range.end, calendars: nil)
    return store.events(matching: predicate)
      .sorted { $0.startDate < $1.startDate }
      .prefix(100)
      .map { CalendarEventSummaryRecord(CalendarEventSummary($0)) }
  }

  func events(from startDate: Date, to endDate: Date, limit: Int? = 20) throws -> [CalendarEventSummary] {
    try requireCalendarAccess()
    let predicate = store.predicateForEvents(withStart: startDate, end: endDate, calendars: nil)
    let events = store.events(matching: predicate).sorted { $0.startDate < $1.startDate }
    let boundedEvents = limit.map { Array(events.prefix($0)) } ?? events
    return boundedEvents.map(CalendarEventSummary.init)
  }

  func presentEvent(id: String) async throws -> String {
    try requireCalendarAccess()
    guard let event = store.event(withIdentifier: id) else {
      throw OnDeviceAIException.eventNotFound
    }
    return await present(event: event)
  }

  func presentDraft(_ draft: CalendarDraftRecord) async throws -> String {
    guard let start = iso8601Date(draft.startDate), let end = iso8601Date(draft.endDate) else {
      throw OnDeviceAIException.invalidDateRange
    }
    return try await presentDraft(
      CalendarDraft(
        title: draft.title,
        startDate: start,
        endDate: end,
        isAllDay: draft.isAllDay,
        location: draft.location,
        notes: draft.notes,
        recurrenceRule: draft.recurrenceRule
      )
    )
  }

  func presentDraft(_ draft: CalendarDraft) async throws -> String {
    try requireCalendarAccess()
    guard draft.startDate < draft.endDate else {
      throw OnDeviceAIException.invalidDateRange
    }
    let event = EKEvent(eventStore: store)
    event.title = draft.title
    event.startDate = draft.startDate
    event.endDate = draft.endDate
    event.isAllDay = draft.isAllDay
    event.location = draft.location
    event.notes = draft.notes
    event.recurrenceRules = try recurrenceRule(draft.recurrenceRule).map { [$0] }
    event.calendar = store.defaultCalendarForNewEvents
    return await present(event: event)
  }

  private func present(event: EKEvent) async -> String {
    guard editorContinuation == nil else { return "cancelled" }
    guard let controller = foregroundViewController() else { return "cancelled" }
    let editor = EKEventEditViewController()
    editor.eventStore = store
    editor.event = event
    editor.editViewDelegate = self

    let token = UUID()
    presentationToken = token
    presentedToken = nil

    return await withCheckedContinuation { continuation in
      editorContinuation = continuation
      controller.present(editor, animated: true) { [weak self] in
        self?.presentedToken = token
      }
      Task { @MainActor [weak self] in
        try? await Task.sleep(nanoseconds: Self.editorPresentationGraceNanoseconds)
        guard let self, self.presentationToken == token, self.presentedToken != token else { return }
        // Completion never fired: the editor never appeared; resolve instead of hanging the await.
        self.resolveEditor(with: "cancelled")
      }
    }
  }

  private func resolveEditor(with result: String) {
    guard let continuation = editorContinuation else { return }
    editorContinuation = nil
    presentationToken = nil
    continuation.resume(returning: result)
  }

  func eventEditViewController(
    _ controller: EKEventEditViewController,
    didCompleteWith action: EKEventEditViewAction
  ) {
    let result: String
    switch action {
    case .saved: result = "saved"
    case .deleted: result = "deleted"
    case .canceled: result = "cancelled"
    @unknown default: result = "cancelled"
    }
    controller.dismiss(animated: true)
    resolveEditor(with: result)
  }

  private func foregroundViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let root = scenes.first(where: { $0.activationState == .foregroundActive })?.windows.first(where: \.isKeyWindow)?.rootViewController
    var controller = root
    while let presented = controller?.presentedViewController { controller = presented }
    return controller
  }
}

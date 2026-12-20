import EventKit
import ExpoModulesCore
import Foundation

public class OnDeviceAIModule: Module {
  private var calendarChangeObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("OnDeviceAI")

    Events("onCalendarStoreChanged")

    // External CalDAV/Exchange sync can land after the first read; forward store changes so JS can refetch.
    OnStartObserving {
      self.calendarChangeObserver = NotificationCenter.default.addObserver(
        forName: .EKEventStoreChanged,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onCalendarStoreChanged", [:])
      }
    }

    OnStopObserving {
      if let observer = self.calendarChangeObserver {
        NotificationCenter.default.removeObserver(observer)
        self.calendarChangeObserver = nil
      }
    }

    AsyncFunction("getCalendarPermissions") { () async -> String in
      permissionStatusString(EKEventStore.authorizationStatus(for: .event))
    }

    AsyncFunction("requestCalendarPermissions") { () async -> String in
      let status = await requestCalendarAuthorization()
      return permissionStatusString(status)
    }

    AsyncFunction("listCalendarEventSummaries") { (startDate: String, endDate: String) async throws -> [CalendarEventSummaryRecord] in
      try await MainActor.run {
        try OnDeviceAICalendarCoordinator.shared.summaries(startDate: startDate, endDate: endDate)
      }
    }

    AsyncFunction("presentCalendarEvent") { (id: String) async throws -> String in
      try await OnDeviceAICalendarCoordinator.shared.presentEvent(id: id)
    }

    AsyncFunction("presentCalendarDraft") { (draft: CalendarDraftRecord) async throws -> String in
      try await OnDeviceAICalendarCoordinator.shared.presentDraft(draft)
    }

    // Calendar data never leaves the device; the caller supplies task busy intervals.
    AsyncFunction("findCalendarOpenings") { (
      startDate: String,
      endDate: String,
      durationMinutes: Int,
      taskBusyIntervals: [TaskBusyIntervalRecord]
    ) async throws -> [AvailabilityChoiceRecord] in
      let (start, end) = try calendarRange(startDate: startDate, endDate: endDate)
      let intervals = taskBusyIntervals.compactMap { interval -> TaskBusyInterval? in
        guard let start = iso8601Date(interval.startDate), let end = iso8601Date(interval.endDate), start < end else {
          return nil
        }
        return TaskBusyInterval(startDate: start, endDate: end)
      }
      let events = try await MainActor.run {
        try OnDeviceAICalendarCoordinator.shared.events(from: start, to: end, limit: nil)
      }
      do {
        return try CalendarAvailability.openings(
          events: events,
          taskBusyIntervals: intervals,
          from: start,
          to: end,
          durationMinutes: durationMinutes
        ).map { choice in
          var record = AvailabilityChoiceRecord()
          record.startDate = iso8601String(choice.startDate)
          record.endDate = iso8601String(choice.endDate)
          return record
        }
      } catch {
        throw OnDeviceAIException(
          code: "INVALID_DATE_RANGE",
          message: "Availability needs a positive duration and an end after the start."
        )
      }
    }

    // Matching runs on-device so calendar titles never leave the phone.
    AsyncFunction("matchCalendarEvents") { (
      query: String,
      startDate: String,
      endDate: String
    ) async throws -> [CalendarEventSummaryRecord] in
      guard let start = iso8601Date(startDate), let end = iso8601Date(endDate), start < end else {
        throw OnDeviceAIException(
          code: "INVALID_DATE_RANGE",
          message: "Match dates must be ISO 8601 timestamps with an end after the start."
        )
      }
      let events = try await MainActor.run {
        try OnDeviceAICalendarCoordinator.shared.events(from: start, to: end, limit: nil)
      }
      return CalendarEventMatcher.matches(events: events, query: query)
        .map(CalendarEventSummaryRecord.init)
    }

    AsyncFunction("createCalendarEvent") { (
      title: String,
      startDate: String,
      endDate: String,
      location: String?,
      recurrenceRuleValue: String?
    ) throws -> [String: Any] in
      try createCalendarEvent(
        title: title,
        startDate: startDate,
        endDate: endDate,
        location: location,
        recurrenceRuleValue: recurrenceRuleValue
      )
    }

    AsyncFunction("getCalendarEvent") { (id: String) throws -> [String: Any] in
      try fetchCalendarEvent(id: id)
    }

    AsyncFunction("updateCalendarEvent") { (
      id: String,
      patch: [String: Any],
      recurrenceScope: String
    ) throws -> [String: Any] in
      try updateCalendarEvent(id: id, patch: patch, recurrenceScope: recurrenceScope)
    }

    AsyncFunction("deleteCalendarEvent") { (id: String, recurrenceScope: String) throws -> Void in
      try deleteCalendarEvent(id: id, recurrenceScope: recurrenceScope)
    }
  }
}

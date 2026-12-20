import EventKit
import Foundation

func createCalendarEvent(
  title: String,
  startDate: String,
  endDate: String,
  location: String?,
  recurrenceRuleValue: String?
) throws -> [String: Any] {
  try requireCalendarAccess()

  guard let start = iso8601Date(startDate), let end = iso8601Date(endDate), start < end else {
    throw OnDeviceAIException.invalidDateRange
  }

  let store = calendarStore
  guard let calendar = store.defaultCalendarForNewEvents else {
    throw OnDeviceAIException(
      code: "CALENDAR_UNAVAILABLE",
      message: "No calendar is available for new events."
    )
  }

  let event = EKEvent(eventStore: store)
  event.title = title
  event.startDate = start
  event.endDate = end
  event.location = location
  event.calendar = calendar
  event.recurrenceRules = try recurrenceRule(recurrenceRuleValue).map { [$0] }
  do {
    try store.save(event, span: .thisEvent)
  } catch {
    throw OnDeviceAIException.writeFailed(error)
  }

  return calendarEventRecord(event)
}

func fetchCalendarEvent(id: String) throws -> [String: Any] {
  try requireCalendarAccess()

  let store = calendarStore
  guard let event = store.event(withIdentifier: id) else {
    throw OnDeviceAIException.eventNotFound
  }

  return calendarEventRecord(event)
}

func updateCalendarEvent(
  id: String,
  patch: [String: Any],
  recurrenceScope: String
) throws -> [String: Any] {
  try requireCalendarAccess()

  let store = calendarStore
  guard let event = store.event(withIdentifier: id) else {
    throw OnDeviceAIException.eventNotFound
  }
  guard event.calendar?.allowsContentModifications ?? false else {
    throw OnDeviceAIException.eventReadOnly
  }

  if let title = patch["title"] as? String {
    event.title = title
  }
  if patch.keys.contains("location") {
    event.location = patch["location"] as? String
  }
  if patch.keys.contains("notes") {
    event.notes = patch["notes"] as? String
  }

  guard let existingStart = event.startDate, let existingEnd = event.endDate else {
    throw OnDeviceAIException(
      code: "INVALID_DATE_RANGE",
      message: "This calendar event does not have a valid time range."
    )
  }
  let start = try patchDate(patch, key: "startDate") ?? existingStart
  let end = try patchDate(patch, key: "endDate") ?? existingEnd
  guard start < end else {
    throw OnDeviceAIException.invalidDateRange
  }
  event.startDate = start
  event.endDate = end

  do {
    try store.save(event, span: calendarSpan(recurrenceScope), commit: true)
  } catch {
    throw OnDeviceAIException.writeFailed(error)
  }
  return calendarEventRecord(event)
}

func deleteCalendarEvent(id: String, recurrenceScope: String) throws {
  try requireCalendarAccess()

  let store = calendarStore
  guard let event = store.event(withIdentifier: id) else {
    throw OnDeviceAIException.eventNotFound
  }
  guard event.calendar?.allowsContentModifications ?? false else {
    throw OnDeviceAIException.eventReadOnly
  }

  do {
    try store.remove(event, span: calendarSpan(recurrenceScope), commit: true)
  } catch {
    throw OnDeviceAIException.writeFailed(error)
  }
}

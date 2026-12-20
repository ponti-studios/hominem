import EventKit
import ExpoModulesCore
import Foundation
import os.log

let onDeviceAILog = OSLog(subsystem: "com.hominem.omiro", category: "OnDeviceAI")

/// The one event store for this module. EventKit asks apps to keep a single long-lived store.
let calendarStore = EKEventStore()

func requireCalendarAccess() throws {
  guard EKEventStore.authorizationStatus(for: .event) == .fullAccess else {
    throw OnDeviceAIException.missingPermission
  }
}

// Formatters are expensive to build and safe to share for read-only parsing and printing.
private let fractionalISOFormatter: ISO8601DateFormatter = {
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return formatter
}()

private let plainISOFormatter: ISO8601DateFormatter = {
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = [.withInternetDateTime]
  return formatter
}()

func iso8601String(_ date: Date) -> String {
  plainISOFormatter.string(from: date)
}

final class OnDeviceAIException: Exception, @unchecked Sendable {
  private let messageText: String
  private let codeText: String

  init(code: String, message: String) {
    self.codeText = code
    self.messageText = message
    super.init()
  }

  override var reason: String { messageText }
  override var code: String { codeText }

  static var missingPermission: OnDeviceAIException {
    OnDeviceAIException(
      code: "MISSING_PERMISSION",
      message: "Calendar access is required for this request."
    )
  }

  static var invalidDateRange: OnDeviceAIException {
    OnDeviceAIException(
      code: "INVALID_DATE_RANGE",
      message: "Calendar event dates must be ISO 8601 timestamps."
    )
  }

  static var eventNotFound: OnDeviceAIException {
    OnDeviceAIException(
      code: "EVENT_NOT_FOUND",
      message: "This calendar event is no longer available."
    )
  }

  static var eventReadOnly: OnDeviceAIException {
    OnDeviceAIException(
      code: "EVENT_READ_ONLY",
      message: "This calendar does not allow changes from Omiro."
    )
  }

  static var invalidRecurrence: OnDeviceAIException {
    OnDeviceAIException(
      code: "INVALID_RECURRENCE_RULE",
      message: "This recurrence pattern is not supported."
    )
  }

  static func writeFailed(_ underlying: Error) -> OnDeviceAIException {
    OnDeviceAIException(
      code: "CALENDAR_WRITE_FAILED",
      message: "This calendar change couldn't be saved: \(underlying.localizedDescription)"
    )
  }
}

func dayFormatter() -> DateFormatter {
  let formatter = DateFormatter()
  formatter.dateFormat = "yyyy-MM-dd"
  formatter.locale = Locale(identifier: "en_US_POSIX")
  formatter.timeZone = .current
  return formatter
}

func iso8601Date(_ value: String) -> Date? {
  fractionalISOFormatter.date(from: value) ?? plainISOFormatter.date(from: value)
}

func patchDate(_ patch: [String: Any], key: String) throws -> Date? {
  guard patch.keys.contains(key) else { return nil }
  guard let value = patch[key] as? String, let date = iso8601Date(value) else {
    throw OnDeviceAIException.invalidDateRange
  }
  return date
}

func calendarRange(startDate: String, endDate: String) throws -> (start: Date, end: Date) {
  guard let start = iso8601Date(startDate), let end = iso8601Date(endDate), start < end else {
    throw OnDeviceAIException.invalidDateRange
  }
  guard end.timeIntervalSince(start) <= 3650 * 24 * 60 * 60 else {
    throw OnDeviceAIException(
      code: "INVALID_DATE_RANGE",
      message: "Calendar event ranges cannot exceed ten years."
    )
  }
  return (start, end)
}

func stableEventId(_ event: EKEvent) -> String {
  event.eventIdentifier ?? event.calendarItemIdentifier
}

func calendarEventRecord(_ event: EKEvent) -> [String: Any] {
  [
    "id": stableEventId(event),
    "title": event.title ?? "Untitled event",
    "startDate": iso8601String(event.startDate),
    "endDate": iso8601String(event.endDate),
    "isAllDay": event.isAllDay,
    "location": event.location as Any,
    "calendarTitle": event.calendar?.title as Any,
    "notes": event.notes as Any,
    "participants": event.attendees?.compactMap { participant in
      participant.name ?? participant.url.absoluteString
    } ?? [],
    "recurrenceDescription": event.recurrenceRules?.first?.description as Any,
    "isEditable": event.calendar?.allowsContentModifications ?? false,
  ]
}

func calendarSpan(_ scope: String) -> EKSpan {
  scope == "futureEvents" ? .futureEvents : .thisEvent
}

func recurrenceRule(_ value: String?) throws -> EKRecurrenceRule? {
  guard let value, !value.isEmpty else { return nil }

  var fields: [String: String] = [:]
  for field in value.uppercased().replacingOccurrences(of: "RRULE:", with: "").split(separator: ";") {
    let parts = field.split(separator: "=", maxSplits: 1).map(String.init)
    guard parts.count == 2, !parts[0].isEmpty, !parts[1].isEmpty, fields[parts[0]] == nil else {
      throw OnDeviceAIException.invalidRecurrence
    }
    fields[parts[0]] = parts[1]
  }
  let supportedFields: Set<String> = ["FREQ", "INTERVAL", "BYDAY", "COUNT"]
  guard fields.keys.allSatisfy(supportedFields.contains) else {
    throw OnDeviceAIException.invalidRecurrence
  }
  let frequency: EKRecurrenceFrequency
  switch fields["FREQ"] {
  case "DAILY": frequency = .daily
  case "WEEKLY": frequency = .weekly
  case "MONTHLY": frequency = .monthly
  case "YEARLY": frequency = .yearly
  default:
    throw OnDeviceAIException.invalidRecurrence
  }
  let interval = max(Int(fields["INTERVAL"] ?? "1") ?? 1, 1)
  var weekdays: [EKRecurrenceDayOfWeek] = []
  for day in fields["BYDAY"]?.split(separator: ",") ?? [] {
    switch day {
    case "MO": weekdays.append(EKRecurrenceDayOfWeek(.monday))
    case "TU": weekdays.append(EKRecurrenceDayOfWeek(.tuesday))
    case "WE": weekdays.append(EKRecurrenceDayOfWeek(.wednesday))
    case "TH": weekdays.append(EKRecurrenceDayOfWeek(.thursday))
    case "FR": weekdays.append(EKRecurrenceDayOfWeek(.friday))
    case "SA": weekdays.append(EKRecurrenceDayOfWeek(.saturday))
    case "SU": weekdays.append(EKRecurrenceDayOfWeek(.sunday))
    default:
      throw OnDeviceAIException.invalidRecurrence
    }
  }
  var end: EKRecurrenceEnd?
  if let count = fields["COUNT"] {
    guard let occurrences = Int(count), occurrences > 0 else {
      throw OnDeviceAIException.invalidRecurrence
    }
    end = EKRecurrenceEnd(occurrenceCount: occurrences)
  }
  return EKRecurrenceRule(
    recurrenceWith: frequency,
    interval: interval,
    daysOfTheWeek: weekdays.isEmpty ? nil : weekdays,
    daysOfTheMonth: nil,
    monthsOfTheYear: nil,
    weeksOfTheYear: nil,
    daysOfTheYear: nil,
    setPositions: nil,
    end: end
  )
}

struct CalendarEventSummaryRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var startDate: String = ""
  @Field var endDate: String = ""
  @Field var isAllDay: Bool = false
  @Field var location: String?
  @Field var calendarTitle: String?
  @Field var isEditable: Bool = false
}

extension CalendarEventSummary {
  init(_ event: EKEvent) {
    self.init(
      id: stableEventId(event),
      title: event.title ?? "Untitled event",
      startDate: event.startDate,
      endDate: event.endDate,
      isAllDay: event.isAllDay,
      location: event.location,
      calendarTitle: event.calendar?.title,
      isEditable: event.calendar?.allowsContentModifications ?? false
    )
  }
}

extension CalendarEventSummaryRecord {
  init(_ event: CalendarEventSummary) {
    self.init()
    id = event.id
    title = event.title
    startDate = iso8601String(event.startDate)
    endDate = iso8601String(event.endDate)
    isAllDay = event.isAllDay
    location = event.location
    calendarTitle = event.calendarTitle
    isEditable = event.isEditable
  }
}

struct CalendarDraftRecord: Record {
  @Field var title: String = ""
  @Field var startDate: String = ""
  @Field var endDate: String = ""
  @Field var isAllDay: Bool = false
  @Field var location: String?
  @Field var notes: String?
  @Field var recurrenceRule: String?
}

struct TaskBusyIntervalRecord: Record {
  @Field var startDate: String = ""
  @Field var endDate: String = ""
}

struct AvailabilityChoiceRecord: Record {
  @Field var startDate: String = ""
  @Field var endDate: String = ""
}

func permissionStatusString(_ status: EKAuthorizationStatus) -> String {
  switch status {
  case .fullAccess:
    return "authorized"
  case .denied, .restricted, .writeOnly:
    return "denied"
  case .notDetermined:
    return "notDetermined"
  @unknown default:
    return "denied"
  }
}

func requestCalendarAuthorization() async -> EKAuthorizationStatus {
  do {
    _ = try await calendarStore.requestFullAccessToEvents()
  } catch {
    os_log(
      "requestCalendarAuthorization: request failed error=%{public}@",
      log: onDeviceAILog,
      type: .error,
      String(describing: error)
    )
  }
  return EKEventStore.authorizationStatus(for: .event)
}

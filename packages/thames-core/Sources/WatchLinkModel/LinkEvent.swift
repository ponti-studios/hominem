/// Whose clock or radio an event comes from.
public enum TelemetrySource: String, Sendable {
  case phone, watch
}

/// The radio between the phone and Watch, from either side.
public enum LinkEvent: String, Sendable {
  case reachable, unreachable
  case liveSendFailed, liveSendRetried
  case statusPullFailed
  case statusApplied, statusIgnoredStale, statusHeld, statusIgnoredAcknowledged
  case clipAcknowledged, clipTransferFailed
}

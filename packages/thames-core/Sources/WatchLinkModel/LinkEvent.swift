public enum TelemetrySource: String, Sendable {
  case phone, watch
}

public enum LinkEvent: String, Sendable {
  case reachable, unreachable
  case liveSendFailed, liveSendRetried
  case statusPullFailed
  case statusApplied, statusIgnoredStale, statusHeld, statusIgnoredAcknowledged
  case clipAcknowledged, clipTransferFailed
}

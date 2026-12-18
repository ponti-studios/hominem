public enum KeepOutcome: String, Sendable, Equatable {
  case created, updated, queued, failed, signedOut, changedElsewhere
}

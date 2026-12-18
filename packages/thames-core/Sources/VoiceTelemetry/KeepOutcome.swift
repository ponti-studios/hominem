/// How far a keep got. Words only, so it can go into telemetry.
public enum KeepOutcome: String, Sendable, Equatable {
  case created, updated, queued, failed, signedOut, changedElsewhere
}

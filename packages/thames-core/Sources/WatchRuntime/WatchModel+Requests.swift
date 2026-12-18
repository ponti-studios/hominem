// Swift: an `extension` adds methods to a type from another file, so a long type can be split
// by what the methods are for.
extension WatchModel {
  /// A request to start talking from outside the screen: the Action button or Siri. While a
  /// recording is running it does nothing, unlike the orb's second tap, which stops and sends it.
  /// During a reply it interrupts and starts listening. (The complication only opens the app.)
  public func requestRecording() {
    guard state != .listening else { return }
    tap()
  }
}

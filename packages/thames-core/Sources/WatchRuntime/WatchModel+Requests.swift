extension WatchModel {
  public func requestRecording() {
    guard state != .listening else { return }
    tap()
  }
}

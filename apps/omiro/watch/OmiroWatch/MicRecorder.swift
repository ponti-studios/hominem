import AVFoundation
import Foundation
import WatchLinkModel

final class MicRecorder: WatchRecorder, @unchecked Sendable {
  private struct Active {
    let recorder: AVAudioRecorder
    let url: URL
  }

  private let queue = DispatchQueue(label: "com.omiro.watch.audio", qos: .userInitiated)
  private let lock = NSLock()
  private var active: [String: Active] = [:]

  func requestPermission() async -> Bool {
    await withCheckedContinuation { continuation in
      AVAudioApplication.requestRecordPermission { continuation.resume(returning: $0) }
    }
  }

  func start() async throws -> WatchMicRecording {
    try await withCheckedThrowingContinuation { continuation in
      queue.async {
        do {
          let session = AVAudioSession.sharedInstance()
          try session.setCategory(.record, mode: .default, options: [])
          try session.setActive(true)
          let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("omiro-watch-\(UUID().uuidString).m4a")
          let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 16_000,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
          ]
          let recorder = try AVAudioRecorder(url: url, settings: settings)
          guard recorder.prepareToRecord(), recorder.record() else {
            throw NSError(
              domain: "OmiroWatchAudio", code: 1,
              userInfo: [NSLocalizedDescriptionKey: "The Watch recorder refused to start."])
          }
          let identifier = UUID().uuidString
          self.lock.withLock { self.active[identifier] = Active(recorder: recorder, url: url) }
          let input = session.currentRoute.inputs.map { "\($0.portName) (\($0.portType.rawValue))" }
            .joined(separator: ", ")
          continuation.resume(returning: WatchMicRecording(identifier: identifier, input: input))
        } catch {
          try? AVAudioSession.sharedInstance().setActive(
            false, options: .notifyOthersOnDeactivation)
          continuation.resume(throwing: error)
        }
      }
    }
  }

  func stop(_ recording: WatchMicRecording) async throws -> (url: URL, durationMs: Int) {
    try await withCheckedThrowingContinuation { continuation in
      queue.async {
        guard
          let taken = self.lock.withLock({ self.active.removeValue(forKey: recording.identifier) })
        else {
          continuation.resume(
            throwing: NSError(
              domain: "OmiroWatchAudio", code: 2,
              userInfo: [NSLocalizedDescriptionKey: "The recording was already stopped."]))
          return
        }
        let durationMs = Int((taken.recorder.currentTime * 1_000).rounded())
        taken.recorder.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        continuation.resume(returning: (taken.url, durationMs))
      }
    }
  }

  func discard(_ recording: WatchMicRecording) async {
    await withCheckedContinuation { continuation in
      queue.async {
        if let taken = self.lock.withLock({ self.active.removeValue(forKey: recording.identifier) })
        {
          taken.recorder.stop()
          try? FileManager.default.removeItem(at: taken.url)
        }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        continuation.resume()
      }
    }
  }
}

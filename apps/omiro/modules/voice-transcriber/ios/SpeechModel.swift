import Foundation
import Transcribe
import os.log

/// The App Group Omiro and Thames keep the model in. Matches the entitlement in app.config.js.
private let speechAppGroup = "group.io.ponti.speech"

/// The optional on-device speech model (Parakeet). One download serves both apps: whichever
/// fetched it, the other finds it ready.
actor SpeechModel {
  static let shared = SpeechModel()

  enum Status: String {
    case notDownloaded, downloading, ready
  }

  private let model = TranscriptionModel.redux
  private var download: Task<Void, Error>?

  private init() {
    TranscriptionEngine.shared.shareModels(appGroup: speechAppGroup)
  }

  var status: Status {
    if download != nil { return .downloading }
    return TranscriptionEngine.shared.isInstalled(model) ? .ready : .notDownloaded
  }

  /// Resolves when the model is on the phone. A second call joins the download in progress.
  func fetch() async throws {
    let task = download ?? Task { [model] in
      try await TranscriptionEngine.shared.download(model: model)
    }
    download = task
    defer { download = nil }
    try await task.value
  }

  /// Frees the space, for every app that shares it.
  func delete() throws {
    TranscriptionEngine.shared.unload()
    try FileManager.default.removeItem(at: TranscriptionEngine.shared.installPath(model))
  }

  /// Loads the model into memory ahead of time, so the first words of a recording don't wait for
  /// it. Does nothing when the model isn't downloaded.
  func warmUp() async {
    guard status == .ready else { return }
    try? await TranscriptionEngine.shared.preload(model: model)
  }

  func canTranscribe(_ locale: Locale) -> Bool {
    status == .ready && model.covers(locale)
  }

  /// The words in audio that is still being recorded, or nil when there are none yet.
  func transcribe(_ samples: [Float], locale: Locale) async -> String? {
    guard canTranscribe(locale) else { return nil }
    do {
      let text = try await TranscriptionEngine.shared.transcribe(
        samples: samples, model: model, language: TranscriptionEngine.languageHint(for: locale)
      ).text
      return text.isEmpty ? nil : text
    } catch {
      os_log(
        "live transcription pass failed error=%{public}@",
        log: voiceTranscriberLog, type: .error, String(describing: error))
      return nil
    }
  }

  /// The words, or nil when Apple's recognizer should handle this recording instead: the model
  /// isn't downloaded, doesn't know the language, failed, or heard nothing.
  func transcribe(_ file: URL, locale: Locale) async -> String? {
    guard canTranscribe(locale) else { return nil }
    do {
      let text = try await TranscriptionEngine.shared.transcribe(
        wav: file, model: model, language: TranscriptionEngine.languageHint(for: locale)
      ).text
      return text.isEmpty ? nil : text
    } catch {
      os_log(
        "speech model failed, falling back error=%{public}@",
        log: voiceTranscriberLog, type: .error, String(describing: error))
      return nil
    }
  }
}

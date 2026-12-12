import ExpoModulesCore
import Speech
import os.log

public class VoiceTranscriberModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VoiceTranscriber")

    Events("onPartialTranscript")

    AsyncFunction("startLiveTranscription") { [weak self] () async throws in
      try await LiveTranscription.shared.start(locale: preferredSpeechLocale()) { text in
        self?.sendEvent("onPartialTranscript", ["text": text])
      }
    }

    AsyncFunction("stopLiveTranscription") { () async in
      await LiveTranscription.shared.stop()
    }

    AsyncFunction("getPermissions") { () async -> String in
      permissionStatusString(SFSpeechRecognizer.authorizationStatus())
    }

    AsyncFunction("requestPermissions") { () async -> String in
      let status = await requestSpeechRecognitionAuthorization()
      return permissionStatusString(status)
    }

    AsyncFunction("getSpeechModelStatus") { () async -> String in
      await SpeechModel.shared.status.rawValue
    }

    AsyncFunction("warmSpeechModel") { () async in
      await SpeechModel.shared.warmUp()
    }

    AsyncFunction("downloadSpeechModel") { () async throws in
      try await SpeechModel.shared.fetch()
    }

    AsyncFunction("deleteSpeechModel") { () async throws in
      try await SpeechModel.shared.delete()
    }

    AsyncFunction("transcribeFile") { (audioUri: String) async throws -> VoiceTranscriptionResult in
      os_log("transcribeFile AsyncFunction invoked", log: voiceTranscriberLog, type: .info)
      await LiveTranscription.shared.stop()
      do {
        let result = try await transcribeAudioFile(at: audioUri)
        os_log("transcribeFile AsyncFunction resolving successfully", log: voiceTranscriberLog, type: .info)
        return result
      } catch {
        os_log("transcribeFile AsyncFunction rejecting: %{public}@", log: voiceTranscriberLog, type: .error, String(describing: error))
        throw error
      }
    }
  }
}

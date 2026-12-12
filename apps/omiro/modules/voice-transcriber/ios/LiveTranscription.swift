import AVFoundation
import Foundation
import os.log

private let sampleRate = 16_000
// The model needs a second of audio before it can say anything.
private let minimumSamples = sampleRate
private let pause = Duration.milliseconds(600)

/// Words while you're still talking. Listens beside the recorder and, about once a second,
/// re-reads everything heard so far, so earlier words get corrected as more context arrives.
/// The finished recording is still transcribed from its file; this is only the preview.
actor LiveTranscription {
  static let shared = LiveTranscription()

  private let engine = AVAudioEngine()
  private let heard = SampleStore()
  private var loop: Task<Void, Never>?
  private var isListening = false
  // Bumped by every start and stop, so a start that was overtaken while loading gives up.
  private var session = 0

  /// Does nothing when the speech model isn't downloaded or doesn't know the language.
  func start(locale: Locale, onText: @escaping @Sendable (String) -> Void) async throws {
    await stop()
    let mine = session
    guard await SpeechModel.shared.canTranscribe(locale), mine == session else { return }

    let input = engine.inputNode
    let inputFormat = input.outputFormat(forBus: 0)
    guard
      inputFormat.sampleRate > 0,
      let target = AVAudioFormat(
        commonFormat: .pcmFormatFloat32, sampleRate: Double(sampleRate), channels: 1,
        interleaved: false)
    else { return }

    heard.clear()
    let converter = BufferConverter()
    input.installTap(onBus: 0, bufferSize: 4096, format: inputFormat) { [heard] buffer, _ in
      guard let converted = try? converter.convertBuffer(buffer, to: target),
        let channel = converted.floatChannelData
      else { return }
      heard.append(UnsafeBufferPointer(start: channel[0], count: Int(converted.frameLength)))
    }
    isListening = true
    engine.prepare()
    try engine.start()

    loop = Task { [heard] in
      var readCount = 0
      while !Task.isCancelled {
        try? await Task.sleep(for: pause)
        let samples = heard.all
        guard !Task.isCancelled, samples.count >= minimumSamples, samples.count > readCount
        else { continue }
        readCount = samples.count
        if let text = await SpeechModel.shared.transcribe(samples, locale: locale),
          !Task.isCancelled
        {
          onText(text)
        }
      }
    }
  }

  /// Returns once the last pass has finished, so the model is free for the final transcript.
  func stop() async {
    session += 1
    if isListening {
      engine.inputNode.removeTap(onBus: 0)
      engine.stop()
      isListening = false
    }
    let running = loop
    loop = nil
    running?.cancel()
    await running?.value
    heard.clear()
  }
}

/// The audio so far. Written from the audio thread, read by the transcription loop.
private final class SampleStore: @unchecked Sendable {
  private let lock = NSLock()
  private var samples: [Float] = []

  var all: [Float] { lock.withLock { samples } }

  func append(_ new: UnsafeBufferPointer<Float>) {
    lock.withLock { samples.append(contentsOf: new) }
  }

  func clear() {
    lock.withLock { samples = [] }
  }
}

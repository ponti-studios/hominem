import AVFoundation
import Foundation
import os.log

private let sampleRate = 16_000
private let minimumSamples = sampleRate
private let pause = Duration.milliseconds(600)

actor LiveTranscription {
  static let shared = LiveTranscription()

  private let engine = AVAudioEngine()
  private let heard = SampleStore()
  private var loop: Task<Void, Never>?
  private var isListening = false
  private var session = 0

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

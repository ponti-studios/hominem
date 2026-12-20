import AVFoundation
import Foundation
import os.log

private let sampleRate = 16_000
private let minimumSamples = sampleRate
private let pause = Duration.milliseconds(600)
// Every pass re-transcribes the audio since the last checkpoint, so cost grows with the window.
// Past this length the window is cut at its quietest moment and the text so far is kept as is.
private let maxWindowSamples = sampleRate * 30
private let splitSearchSamples = sampleRate * 2
private let splitFrameSamples = sampleRate / 10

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
      var committed = ""
      var windowStart = 0
      var readCount = 0
      while !Task.isCancelled {
        try? await Task.sleep(for: pause)
        let total = heard.count
        guard !Task.isCancelled, total - windowStart >= minimumSamples, total > readCount
        else { continue }
        readCount = total
        var window = heard.samples(from: windowStart)
        if window.count > maxWindowSamples {
          let split = Self.quietestSplit(in: window)
          let head = Array(window[..<split])
          if let text = await SpeechModel.shared.transcribe(head, locale: locale),
            !Task.isCancelled
          {
            committed = Self.join(committed, text)
          }
          windowStart += split
          window = Array(window[split...])
          guard window.count >= minimumSamples else { continue }
        }
        if let text = await SpeechModel.shared.transcribe(window, locale: locale),
          !Task.isCancelled
        {
          onText(Self.join(committed, text))
        }
      }
    }
  }

  private static func join(_ committed: String, _ text: String) -> String {
    committed.isEmpty ? text : "\(committed) \(text)"
  }

  /// The quietest 100 ms frame in the last two seconds of the window, so the cut lands between words.
  private static func quietestSplit(in samples: [Float]) -> Int {
    let end = samples.count
    let begin = max(minimumSamples, end - splitSearchSamples)
    var best = end
    var bestEnergy = Float.greatestFiniteMagnitude
    var frame = begin
    while frame + splitFrameSamples <= end {
      var energy: Float = 0
      for index in frame..<(frame + splitFrameSamples) { energy += samples[index] * samples[index] }
      if energy < bestEnergy {
        bestEnergy = energy
        best = frame + splitFrameSamples / 2
      }
      frame += splitFrameSamples
    }
    return best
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

  var count: Int { lock.withLock { samples.count } }

  func samples(from start: Int) -> [Float] { lock.withLock { Array(samples[start...]) } }

  func append(_ new: UnsafeBufferPointer<Float>) {
    lock.withLock { samples.append(contentsOf: new) }
  }

  func clear() {
    lock.withLock { samples = [] }
  }
}

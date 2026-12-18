import AVFoundation
import ExpoModulesCore
import QuartzCore
import SwiftUI
import UIKit
import WaveformCore
import WaveformUI

private let orbBands = 24
private let orbColumnsPerSecond = 120.0
private let orbFFTSize = 2_048

private enum OrbInputKind: String {
  case none
  case microphone
  case file
}

private enum OrbFeedError: LocalizedError {
  case permissionDenied
  case microphoneUnavailable
  case invalidAudioURL
  case unreadableAudio

  var errorDescription: String? {
    switch self {
    case .permissionDenied:
      return "Microphone permission is required to draw the listening orb."
    case .microphoneUnavailable:
      return "The microphone is not available."
    case .invalidAudioURL:
      return "The audio file URL is invalid."
    case .unreadableAudio:
      return "The audio file could not be read."
    }
  }
}

/// The microphone as a spectrum ring. Mirrors WaveformCore.LiveInput's tap without taking
/// ownership of the app's audio session; the app configures its session as usual.
private final class MicrophoneFeed: @unchecked Sendable {
  let spectrum = SpectrumRing(bands: orbBands, capacity: 8192)
  let clock = StreamClock()
  private(set) var sampleRate = 48_000.0
  private let engine = AVAudioEngine()
  private var tapInstalled = false
  private var builder: SpectrumBuilder?

  func start() async throws {
    let granted = await AVCaptureDevice.requestAccess(for: .audio)
    guard granted else { throw OrbFeedError.permissionDenied }
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw OrbFeedError.microphoneUnavailable
    }
    sampleRate = format.sampleRate
    let builder = SpectrumBuilder(
      sampleRate: format.sampleRate, columnsPerSecond: orbColumnsPerSecond,
      fftSize: orbFFTSize, bands: orbBands, lowHz: 80,
      highHz: min(8_000, format.sampleRate / 2))
    self.builder = builder
    let spectrum = spectrum
    let clock = clock
    let rate = format.sampleRate
    input.installTap(onBus: 0, bufferSize: 512, format: format) { [builder] buffer, when in
      guard let data = buffer.floatChannelData?[0] else { return }
      if when.isHostTimeValid {
        clock.update(
          hostSeconds: AVAudioTime.seconds(forHostTime: when.hostTime),
          streamSeconds: Double(builder.samplesSeen) / rate)
      }
      builder.feed(data, count: Int(buffer.frameLength)) { values in
        spectrum.append(values)
      }
    }
    tapInstalled = true
    engine.prepare()
    do {
      try engine.start()
    } catch {
      removeTap()
      throw error
    }
  }

  func stop() {
    removeTap()
    engine.stop()
  }

  private func removeTap() {
    guard tapInstalled else { return }
    engine.inputNode.removeTap(onBus: 0)
    tapInstalled = false
  }
}

/// Quiet synthetic waveform for thinking and speaking states until real audio is provided.
private final class AmbientFeed: @unchecked Sendable {
  let spectrum = SpectrumRing(bands: orbBands, capacity: 8192)
  let clock = StreamClock()
  let sampleRate = 48_000.0
  private let queue = DispatchQueue(label: "waveform.orb.ambient")
  private var timer: DispatchSourceTimer?
  private var cancelled = false
  private let speaking: Bool

  init(speaking: Bool) {
    self.speaking = speaking
  }

  func start() {
    let started = CACurrentMediaTime()
    let spectrum = spectrum
    let clock = clock
    let speaking = speaking
    var written = 0
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now(), repeating: .milliseconds(16), leeway: .milliseconds(1))
    timer.setEventHandler {
      let now = CACurrentMediaTime()
      let streamTime = now - started
      clock.update(hostSeconds: now, streamSeconds: streamTime)
      let target = Int((streamTime + 0.2) * orbColumnsPerSecond)
      var frame = [Float](repeating: 0, count: orbBands)
      while written < target {
        let t = Float(written)
        for band in 0..<orbBands {
          let b = Float(band) / Float(orbBands - 1)
          if speaking {
            let syllable = 0.5 + 0.5 * sin(t * 0.42)
            let phrase = 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 0.06))
            let colour = 0.55 + 0.45 * sin(t * 0.13 + b * 5.0) * sin(t * 0.07 + b * 2.3)
            frame[band] = max(0.0005, 0.008 + 0.08 * syllable * phrase * abs(colour))
          } else {
            let wave = 0.5 + 0.5 * sin(t * 0.16 + b * 4.0)
            let breathing = 0.7 + 0.3 * sin(t * 0.045)
            frame[band] = max(0.0005, 0.004 + 0.012 * wave * breathing)
          }
        }
        frame.withUnsafeBufferPointer { spectrum.append($0) }
        written += 1
      }
    }
    self.timer = timer
    timer.resume()
  }

  func stop() {
    cancelled = true
    timer?.cancel()
    timer = nil
  }
}

/// Decodes a file into a spectrum and replays its columns at listening speed. It does not play
/// audio; apps keep owning playback and pass the file they are playing.
private final class FileFeed: @unchecked Sendable {
  let spectrum = SpectrumRing(bands: orbBands, capacity: 8192)
  let clock = StreamClock()
  private let queue = DispatchQueue(label: "waveform.orb.file")
  private var timer: DispatchSourceTimer?
  private var cancelled = false

  func load(uri: String, completion: @escaping @Sendable (Result<Double, Error>) -> Void) {
    queue.async { [weak self] in
      if self?.cancelled == true { return }
      guard let url = URL(string: uri), url.isFileURL else {
        completion(.failure(OrbFeedError.invalidAudioURL))
        return
      }
      guard let file = try? AVAudioFile(forReading: url) else {
        completion(.failure(OrbFeedError.unreadableAudio))
        return
      }
      let format = file.processingFormat
      let rate = format.sampleRate
      guard
        rate > 0,
        let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8_192)
      else {
        completion(.failure(OrbFeedError.unreadableAudio))
        return
      }
      let builder = SpectrumBuilder(
        sampleRate: rate, columnsPerSecond: orbColumnsPerSecond, fftSize: orbFFTSize,
        bands: orbBands, lowHz: 80, highHz: min(8_000, rate / 2))
      var collected: [Float] = []
      while file.framePosition < file.length {
        if self?.cancelled == true { return }
        do {
          try file.read(into: buffer, frameCount: 8_192)
        } catch {
          break
        }
        guard buffer.frameLength > 0 else { break }
        if let data = buffer.floatChannelData?[0] {
          builder.feed(data, count: Int(buffer.frameLength)) { values in
            collected.append(contentsOf: values)
          }
        } else {
          break
        }
      }
      if self?.cancelled == true { return }
      self?.begin(collected: collected)
      completion(.success(rate))
    }
  }

  private func begin(collected: [Float]) {
    let totalFrames = collected.count / orbBands
    guard totalFrames > 0 else { return }
    let started = CACurrentMediaTime()
    var frameIndex = 0
    let spectrum = spectrum
    let clock = clock
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now(), repeating: .milliseconds(16), leeway: .milliseconds(1))
    timer.setEventHandler {
      let now = CACurrentMediaTime()
      let elapsed = now - started
      clock.update(hostSeconds: now, streamSeconds: elapsed)
      let target = min(totalFrames, Int((elapsed + 0.2) * orbColumnsPerSecond))
      while frameIndex < target {
        collected.withUnsafeBufferPointer { all in
          let slice = UnsafeBufferPointer(
            rebasing: all[(frameIndex * orbBands)..<((frameIndex + 1) * orbBands)])
          spectrum.append(slice)
        }
        frameIndex += 1
      }
    }
    self.timer = timer
    timer.resume()
  }

  func stop() {
    queue.async { [weak self] in
      self?.cancelled = true
      self?.timer?.cancel()
      self?.timer = nil
    }
  }
}

@MainActor
private final class OrbPropsModel: ObservableObject {
  @Published var state = "idle"
  @Published var size: CGFloat = 64
  @Published var tint = Color(UIColor.systemMint)
  @Published var paused = false
}

@MainActor
private final class OrbAudioSource: ObservableObject {
  @Published private(set) var spectrum = SpectrumRing(bands: orbBands, capacity: 8192)
  @Published private(set) var clock = StreamClock()
  @Published private(set) var sampleRate = 48_000.0
  @Published private(set) var revision = 0

  var onError: ((String, String) -> Void)?

  private var micFeed: MicrophoneFeed?
  private var ambientFeed: AmbientFeed?
  private var fileFeed: FileFeed?
  private var generation = 0

  private var desiredState = "idle"
  private var desiredInput = "none"
  private var desiredURI: String?
  private var desiredPaused = false
  private var visible = false
  private var activeKey = ""

  func update(state: String, input: String, uri: String?, paused: Bool, visible: Bool) {
    desiredState = state
    desiredInput = input
    desiredURI = uri
    desiredPaused = paused
    self.visible = visible
    apply()
  }

  private func sourceKey() -> String? {
    guard visible, !desiredPaused else { return nil }
    switch desiredInput {
    case "microphone":
      return "microphone"
    case "file":
      guard let uri = desiredURI, !uri.isEmpty else { return nil }
      return "file:\(uri)"
    default:
      if desiredState == "thinking" || desiredState == "speaking" {
        return "ambient:\(desiredState)"
      }
      return nil
    }
  }

  private func apply() {
    let requested = sourceKey()
    guard requested != activeKey else { return }
    stopFeeds()
    activeKey = requested ?? ""
    guard let requested else { return }
    generation += 1
    let mine = generation

    if requested == "microphone" {
      let feed = MicrophoneFeed()
      micFeed = feed
      Task { @MainActor [weak self] in
        do {
          try await feed.start()
          guard let self, self.generation == mine, self.micFeed === feed else {
            feed.stop()
            return
          }
          self.spectrum = feed.spectrum
          self.clock = feed.clock
          self.sampleRate = feed.sampleRate
          self.revision += 1
        } catch {
          guard let self, self.generation == mine else { return }
          feed.stop()
          self.micFeed = nil
          self.activeKey = ""
          self.onError?("microphone-unavailable", error.localizedDescription)
        }
      }
    } else if requested.hasPrefix("ambient:") {
      let feed = AmbientFeed(speaking: requested == "ambient:speaking")
      ambientFeed = feed
      spectrum = feed.spectrum
      clock = feed.clock
      sampleRate = feed.sampleRate
      revision += 1
      feed.start()
    } else if requested.hasPrefix("file:"), let uri = desiredURI {
      let feed = FileFeed()
      fileFeed = feed
      spectrum = feed.spectrum
      clock = feed.clock
      revision += 1
      feed.load(uri: uri) { [weak self] result in
        Task { @MainActor in
          guard let self, self.generation == mine, self.fileFeed === feed else { return }
          switch result {
          case .success(let rate):
            self.sampleRate = rate
            self.revision += 1
          case .failure(let error):
            self.fileFeed = nil
            self.activeKey = ""
            self.onError?("file-unavailable", error.localizedDescription)
          }
        }
      }
    }
  }

  private func stopFeeds() {
    generation += 1
    micFeed?.stop()
    micFeed = nil
    ambientFeed?.stop()
    ambientFeed = nil
    fileFeed?.stop()
    fileFeed = nil
    spectrum = SpectrumRing(bands: orbBands, capacity: 8192)
    clock = StreamClock()
    sampleRate = 48_000.0
    revision += 1
  }
}

private struct OrbSurfaceView: View {
  @ObservedObject var model: OrbPropsModel
  @ObservedObject var source: OrbAudioSource
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private static let baseStyle = OrbStyle(
    dotBase: 1.3, dotGrowth: 0.4, contrast: 1.5, opacities: [0.18, 0.4, 0.62, 1.0],
    spinRate: 0.08)

  private static func style(side: CGFloat, gain: Float = 0.31) -> OrbStyle {
    let radius = Float(side) / 2 / (1 + gain) * 0.94
    let grow = side > 0 ? radius * 2.09 / 46 / baseStyle.dotBase : 1
    var scaled = baseStyle
    scaled.dotBase = baseStyle.dotBase * grow
    scaled.dotGrowth = baseStyle.dotGrowth * grow
    scaled.farScale = 0.37
    return scaled
  }

  var body: some View {
    SpectrumOrbView(
      spectrum: source.spectrum,
      columnsPerSecond: orbColumnsPerSecond,
      sampleRate: source.sampleRate,
      fftSize: orbFFTSize,
      clock: source.clock,
      latency: 0.06,
      scale: .decibels(floor: -66),
      gain: 0.31,
      historySeconds: 0.6,
      showStats: false,
      turning: !model.paused && !reduceMotion,
      tint: model.tint,
      dotCount: 120,
      style: Self.style(side: model.size)
    )
    .frame(width: model.size, height: model.size)
    .id(source.revision)
  }
}

@MainActor
final class WaveformOrbView: ExpoView {
  let onOrbError = EventDispatcher()

  private let model = OrbPropsModel()
  private let source = OrbAudioSource()
  private var host: UIHostingController<AnyView>?

  private var stateValue = "idle"
  private var sizeValue: CGFloat = 64
  private var tintValue = UIColor.systemMint
  private var pausedValue = false
  private var inputKindValue = "none"
  private var uriValue: String?
  private var isVisible = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let host = UIHostingController(
      rootView: AnyView(OrbSurfaceView(model: model, source: source)))
    self.host = host
    isUserInteractionEnabled = false
    backgroundColor = .clear
    host.view.backgroundColor = .clear
    host.safeAreaRegions = []
    host.view.frame = bounds
    host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(host.view)
    source.onError = { [weak self] code, message in
      self?.onOrbError(["code": code, "message": message])
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    isVisible = window != nil
    if isVisible, host?.parent == nil, let parent = nearestViewController(),
      let host
    {
      parent.addChild(host)
      host.didMove(toParent: parent)
    }
    refresh()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host?.view.frame = bounds
  }

  func setState(_ value: String?) {
    if let value, ["idle", "listening", "thinking", "speaking"].contains(value) {
      stateValue = value
    } else {
      stateValue = "idle"
    }
    refresh()
  }

  func setSize(_ value: Double?) {
    sizeValue = CGFloat(max(1, value ?? 64))
    refresh()
  }

  func setTint(_ value: UIColor?) {
    tintValue = value ?? .systemMint
    refresh()
  }

  func setPaused(_ value: Bool?) {
    pausedValue = value ?? false
    refresh()
  }

  func setInputKind(_ value: String?) {
    inputKindValue = OrbInputKind(rawValue: value ?? "none")?.rawValue ?? "none"
    refresh()
  }

  func setURI(_ value: String?) {
    uriValue = value
    refresh()
  }

  private func refresh() {
    model.state = stateValue
    model.size = sizeValue
    model.tint = Color(tintValue)
    model.paused = pausedValue
    source.update(
      state: stateValue, input: inputKindValue, uri: uriValue, paused: pausedValue,
      visible: isVisible)
  }

  private func nearestViewController() -> UIViewController? {
    sequence(first: next, next: { $0?.next }).lazy.compactMap { $0 as? UIViewController }.first
  }
}

public class WaveformOrbModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WaveformOrb")

    View(WaveformOrbView.self) {
      Events("onOrbError")

      Prop("state") { (view, value: String?) in
        view.setState(value)
      }
      Prop("size") { (view, value: Double?) in
        view.setSize(value)
      }
      Prop("tint") { (view, value: UIColor?) in
        view.setTint(value)
      }
      Prop("paused") { (view, value: Bool?) in
        view.setPaused(value)
      }
      Prop("inputKind") { (view, value: String?) in
        view.setInputKind(value)
      }
      Prop("uri") { (view, value: String?) in
        view.setURI(value)
      }
    }
  }
}

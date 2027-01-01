import AVFoundation
import MediaPlayer
import ThamesCore
import UIKit

// Swift: iOS has ONE shared audio session per app; its "category" says whether the app plays,
// records or both and whether Bluetooth is allowed. `AVAudioSession.sharedInstance()` is that
// singleton. Configure it once (setting it repeatedly makes Bluetooth headphones glitch).
enum PlaybackSession {
  /// Sets the play-and-record category once. Setting it again for every cue or reply chunk makes
  /// Bluetooth headphones renegotiate their route, which is heard as a delay.
  static func ensure() {
    let session = AVAudioSession.sharedInstance()
    let wanted: AVAudioSession.CategoryOptions = [
      .allowBluetoothHFP, .allowBluetoothA2DP, .defaultToSpeaker,
    ]
    if session.category != .playAndRecord || !session.categoryOptions.isSuperset(of: wanted) {
      try? session.setCategory(.playAndRecord, mode: .default, options: wanted)
    }
    try? session.setActive(true)
  }
}

// Swift: CuePlayer makes its own short sounds by computing sine waves into a WAV file in memory,
// so the app ships no sound files. `[ObjectIdentifier: (player:, done:)]` is a dictionary keyed
// by object identity whose values are labeled tuples holding the player and its completion
// callback. `makePlayer` / `bloops` / `wavFile` are the sound maker; skim them.
/// Short non-verbal sounds that tell someone with their eyes off the screen what
/// Thames is doing. The sounds are synthesized here, so there are no audio assets.
final class CuePlayer: NSObject, AVAudioPlayerDelegate {
  enum Cue: String {
    case start, sent, thinking, error, pause, resume, saved, online
  }

  private var players: [ObjectIdentifier: (player: AVAudioPlayer, done: () -> Void)] = [:]
  private var thinkingPlayer: AVAudioPlayer?
  private let sampleRate = 24_000.0

  // Swift: `completion: @escaping () -> Void` is a callback stored for later, an old-style
  // alternative to `async`. `NativeCues` (ConversationBridge.swift) wraps it with `await`.
  /// Plays `cue` and calls `completion` once it has finished, so the caller can
  /// open the microphone only after the chime is over.
  func play(_ cue: Cue, completion: @escaping () -> Void) {
    guard let player = makePlayer(cue) else {
      completion()
      return
    }
    player.delegate = self
    players[ObjectIdentifier(player)] = (player, completion)
    if !player.play() {
      players[ObjectIdentifier(player)] = nil
      completion()
    }
  }

  func startThinking() {
    guard thinkingPlayer == nil, let player = makePlayer(.thinking) else { return }
    player.numberOfLoops = -1
    player.play()
    thinkingPlayer = player
  }

  func stopThinking() {
    thinkingPlayer?.stop()
    thinkingPlayer = nil
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    finish(player)
  }
  func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) { finish(player) }

  private func finish(_ player: AVAudioPlayer) {
    guard let entry = players.removeValue(forKey: ObjectIdentifier(player)) else { return }
    entry.done()
  }

  // MARK: Tones

  private func makePlayer(_ cue: Cue) -> AVAudioPlayer? {
    PlaybackSession.ensure()
    guard let player = try? AVAudioPlayer(data: cachedWav(for: cue)) else { return nil }
    player.volume = cue == .thinking ? 0.3 : 0.6
    player.prepareToPlay()
    return player
  }

  private var wavCache: [Cue: Data] = [:]
  private func cachedWav(for cue: Cue) -> Data {
    if let data = wavCache[cue] { return data }
    let data = wav(for: cue)
    wavCache[cue] = data
    return data
  }

  /// Each cue is a few "bloops": (note in Hz, seconds after the cue starts). All the notes come from one
  /// pentatonic scale (C, E, G, from C4 to G5) so no two cues clash, and no note is above G5 (784 Hz). A
  /// bloop glides up to 1.25 times its note, so the G5 of `.online` reaches about 980 Hz at its peak. The
  /// study that chose the sound family is docs/motion/sounds.html.
  private func wav(for cue: Cue) -> Data {
    switch cue {
    case .start: return bloops([(392, 0), (523.25, 0.11)])  // rising: you're on
    case .sent: return bloops([(523.25, 0)])  // one soft bloop: got it
    case .thinking: return bloops([(329.63, 0)], length: 1.4)  // faint slow pulse while working
    case .pause: return bloops([(392, 0), (329.63, 0.1)])  // falling: paused
    case .resume: return bloops([(329.63, 0), (392, 0.1)])  // rising: back on
    case .saved: return bloops([(523.25, 0), (523.25, 0.09)])  // two quick bloops: saved, not lost
    // Rising: service is back.
    case .online: return bloops([(523.25, 0), (659.25, 0.09), (783.99, 0.18)])
    case .error: return bloops([(329.63, 0), (261.63, 0.16)])  // gently falling: something's wrong
    }
  }

  /// How long one bloop rings, and how fast its pitch climbs at the start.
  private enum Bloop {
    static let ring = 0.2
    static let attack = 0.008
    static let glide = 0.07
    /// The pitch starts at 0.62 of the note and glides up to 1.25 times it: the "bloop".
    static let from = 0.62
    static let to = 1.25
    /// Half of full scale before the player's own volume, as in the study.
    static let level = 0.5
    /// The decay runs down to this fraction of the level (about -74 dB), then stops.
    static let floor = 0.0001
  }

  // Swift: `[(frequency: Double, start: Double)]` is an array of labeled tuples. Each note is added
  // into one shared buffer of `Double` samples (a bloop's tail can overlap the next note), then the
  // buffer is converted to 16-bit integers for the WAV file.
  /// Mixes the notes into one sound. `length` pads it with silence (the thinking pulse repeats from it).
  private func bloops(_ notes: [(frequency: Double, start: Double)], length: Double? = nil) -> Data
  {
    let end = (notes.map(\.start).max() ?? 0) + Bloop.ring
    let total = Int(max(length ?? 0, end) * sampleRate)
    var mix = [Double](repeating: 0, count: total)
    for note in notes {
      let first = Int(note.start * sampleRate)
      var phase = 0.0
      for index in 0..<Int(Bloop.ring * sampleRate) where first + index < total {
        let seconds = Double(index) / sampleRate
        // The pitch climbs exponentially during the glide, then holds.
        let ratio = Bloop.from * pow(Bloop.to / Bloop.from, min(1, seconds / Bloop.glide))
        phase += 2 * .pi * note.frequency * ratio / sampleRate
        // A quick rise, then an exponential fade, so it starts softly and rings out instead of cutting.
        let rise = min(1, seconds / Bloop.attack)
        let fade =
          seconds < Bloop.attack
          ? 1 : pow(Bloop.floor, (seconds - Bloop.attack) / (Bloop.ring - Bloop.attack))
        mix[first + index] += sin(phase) * Bloop.level * rise * fade
      }
    }
    let samples = mix.map { Int16(max(-1, min(1, $0)) * Double(Int16.max)) }
    return Self.wavFile(samples: samples, sampleRate: Int(sampleRate))
  }

  static func wavFile(samples: [Int16], sampleRate: Int) -> Data {
    var data = Data()
    func append<T: FixedWidthInteger>(_ value: T) {
      var little = value.littleEndian
      withUnsafeBytes(of: &little) { data.append(contentsOf: $0) }
    }
    let byteCount = samples.count * 2
    data.append(contentsOf: Array("RIFF".utf8))
    append(UInt32(36 + byteCount))
    data.append(contentsOf: Array("WAVEfmt ".utf8))
    append(UInt32(16))
    append(UInt16(1))
    append(UInt16(1))
    append(UInt32(sampleRate))
    append(UInt32(sampleRate * 2))
    append(UInt16(2))
    append(UInt16(16))
    data.append(contentsOf: Array("data".utf8))
    append(UInt32(byteCount))
    for sample in samples { append(sample) }
    return data
  }
}

// Swift: Thames shows what it is saying as the "Now Playing" item so AirPods presses and the lock
// screen controls send commands to it. `MPRemoteCommandCenter` is Apple's API for those remote
// commands; `addTarget { ... }` registers a handler like `addEventListener` and returns a token
// that is used to remove it later (`removeTarget`).
/// Thames is the "now playing" app only while a reply is spoken (or paused): the lock screen and
/// AirPods can then pause and resume it, and a double press starts a turn. When nothing is spoken
/// Thames lets go, so it doesn't take the controls away from music.
final class Headset {
  static let shared = Headset()
  private var targets: [(MPRemoteCommand, Any)] = []
  /// "toggle" for play/pause presses (a single AirPods press); "talk" for next track (a double press).
  var onCommand: ((AudioEvent) -> Void)?

  /// A reply is playing (or paused), or nothing is (nil).
  func show(_ reply: NowPlayingInfo?) {
    let info = MPNowPlayingInfoCenter.default()
    guard let reply else {
      release()
      return
    }
    registerCommands()
    info.nowPlayingInfo = [
      MPMediaItemPropertyTitle: reply.title,
      MPMediaItemPropertyArtist: "Thames",
      MPNowPlayingInfoPropertyElapsedPlaybackTime: reply.elapsed,
      MPNowPlayingInfoPropertyPlaybackRate: reply.paused || reply.stalled ? 0.0 : 1.0,
    ]
    info.playbackState = reply.paused ? .paused : .playing
  }

  private func press(_ command: String) {
    onCommand?(.headset(command))
  }

  private func registerCommands() {
    guard targets.isEmpty else { return }
    let center = MPRemoteCommandCenter.shared()
    for command in [center.togglePlayPauseCommand, center.playCommand, center.pauseCommand] {
      command.isEnabled = true
      let token = command.addTarget { [weak self] _ in
        self?.press("toggle")
        return .success
      }
      targets.append((command, token))
    }
    center.nextTrackCommand.isEnabled = true
    targets.append(
      (
        center.nextTrackCommand,
        center.nextTrackCommand.addTarget { [weak self] _ in
          self?.press("talk")
          return .success
        }
      ))
  }

  /// Gives the controls and the widget back.
  private func release() {
    for (command, token) in targets { command.removeTarget(token) }
    targets = []
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    MPNowPlayingInfoCenter.default().playbackState = .stopped
  }
}

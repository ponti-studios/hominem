import Foundation
import React
import ThamesCore

// Swift: the same pattern as MemoryBridge.swift. JavaScript calls these `@objc` methods (listed in
// SpeechPackBridge.m); each answers with every pack's state, and a "speechPacks" event carries the
// new states while a download moves. The downloading and the models live in ThamesCore's
// `SpeechPacks`; this file only connects them to React Native.
@objc(SpeechPackBridge)
final class SpeechPackBridge: RCTEventEmitter {
  private var observing = false

  @objc override static func requiresMainQueueSetup() -> Bool { false }
  override func supportedEvents() -> [String]! { ["speechPacks"] }

  override func startObserving() {
    observing = true
    Task {
      await SpeechPacks.shared.watch { [weak self] states in self?.emit(states) }
      emit(await SpeechPacks.shared.current())
    }
  }

  override func stopObserving() { observing = false }

  private func emit(_ states: [SpeechPack: PackState]) {
    guard observing else { return }
    sendEvent(withName: "speechPacks", body: Self.screen(states))
  }

  /// Rows in a fixed order: what each pack is, how big, and where it stands.
  private static func screen(_ states: [SpeechPack: PackState]) -> [[String: Any]] {
    SpeechPack.allCases.map { pack in
      let state = states[pack] ?? .notDownloaded
      var progress = 0.0
      var word = "notDownloaded"
      switch state {
      case .notDownloaded: word = "notDownloaded"
      case .downloading(let fraction):
        word = "downloading"
        progress = fraction
      case .ready: word = "ready"
      case .failed: word = "failed"
      }
      return [
        "id": pack.rawValue, "megabytes": pack.megabytes, "state": word, "progress": progress,
      ]
    }
  }

  @objc func states(
    _ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    Task { resolve(Self.screen(await SpeechPacks.shared.current())) }
  }

  @objc func download(
    _ id: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let pack = SpeechPack(rawValue: id) else { return reject("pack", "No such pack", nil) }
    Task {
      await SpeechPacks.shared.download(pack)
      resolve(Self.screen(await SpeechPacks.shared.current()))
    }
  }

  @objc func cancel(
    _ id: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let pack = SpeechPack(rawValue: id) else { return reject("pack", "No such pack", nil) }
    Task {
      await SpeechPacks.shared.cancel(pack)
      resolve(Self.screen(await SpeechPacks.shared.current()))
    }
  }

  @objc func remove(
    _ id: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let pack = SpeechPack(rawValue: id) else { return reject("pack", "No such pack", nil) }
    Task {
      await SpeechPacks.shared.delete(pack)
      resolve(Self.screen(await SpeechPacks.shared.current()))
    }
  }
}

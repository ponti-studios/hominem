import Foundation
import WatchLinkModel

final class DiskClips: WatchClips, @unchecked Sendable {
  private let pendingKey = "Omiro.pendingWatchTurn.v1"
  private let dismissedKey = "Omiro.dismissedProcessingErrorRevision.v1"

  func makeDurable(_ url: URL, id: String) async throws -> URL {
    let base = try FileManager.default.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    )
    .appendingPathComponent("Omiro/WatchRecordings", isDirectory: true)
    try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var directory = base
    try directory.setResourceValues(values)
    let durable = base.appendingPathComponent("\(id).m4a")
    if FileManager.default.fileExists(atPath: durable.path) {
      try FileManager.default.removeItem(at: durable)
    }
    try FileManager.default.moveItem(at: url, to: durable)
    return durable
  }

  func exists(_ path: String) -> Bool { FileManager.default.fileExists(atPath: path) }
  func remove(_ path: String) { try? FileManager.default.removeItem(atPath: path) }

  func loadPending() -> PendingWatchTurn? {
    guard let data = UserDefaults.standard.data(forKey: pendingKey) else { return nil }
    return try? JSONDecoder().decode(PendingWatchTurn.self, from: data)
  }

  func savePending(_ turn: PendingWatchTurn?) {
    guard let turn, let data = try? JSONEncoder().encode(turn) else {
      UserDefaults.standard.removeObject(forKey: pendingKey)
      return
    }
    UserDefaults.standard.set(data, forKey: pendingKey)
  }

  var dismissedErrorRevision: Double {
    get { UserDefaults.standard.double(forKey: dismissedKey) }
    set { UserDefaults.standard.set(newValue, forKey: dismissedKey) }
  }
}

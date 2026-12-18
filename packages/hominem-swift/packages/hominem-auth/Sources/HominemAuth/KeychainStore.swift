import Foundation
import Security

/// On macOS a shared access group only works in the data-protection keychain.
public struct KeychainStore: Sendable {
  private let service: String
  private let accessGroup: String?

  public init(
    service: String = "com.hominem.auth",
    accessGroup: String? = nil
  ) {
    self.service = service
    self.accessGroup = accessGroup
  }

  private func baseQuery(forKey key: String) -> [String: Any] {
    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: key,
    ]
    if let accessGroup {
      query[kSecAttrAccessGroup as String] = accessGroup
      #if os(macOS)
        query[kSecUseDataProtectionKeychain as String] = true
      #endif
    }
    return query
  }

  public func set(_ value: String, forKey key: String) throws {
    let data = Data(value.utf8)
    let base = baseQuery(forKey: key)
    let attributes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(base as CFDictionary, attributes as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(base.merging(attributes) { $1 } as CFDictionary, nil)
    }
    guard status == errSecSuccess else {
      if status == errSecInteractionNotAllowed {
        throw KeychainError.interactionNotAllowed
      }
      throw KeychainError.writeFailed(status: Int(status))
    }
  }

  public func get(_ key: String) throws -> String? {
    var query = baseQuery(forKey: key)
    query[kSecReturnData as String] = true
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: AnyObject?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    if status == errSecInteractionNotAllowed {
      throw KeychainError.interactionNotAllowed
    }
    guard status == errSecSuccess else {
      throw KeychainError.readFailed(status: Int(status))
    }
    guard let data = result as? Data else {
      throw KeychainError.unexpectedData
    }
    return String(data: data, encoding: .utf8)
  }

  public func delete(_ key: String) throws {
    let status = SecItemDelete(baseQuery(forKey: key) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else {
      throw KeychainError.writeFailed(status: Int(status))
    }
  }
}

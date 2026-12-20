import Foundation

public final class SessionStore: @unchecked Sendable {
  private let keychain: KeychainStore
  private let tokenKey = "session_token/v1"
  private let legacyTokenKey = "session_token"
  private let cookiesKey = "session_cookies/v1"
  private let userKey = "session_user"

  public init(keychain: KeychainStore = KeychainStore()) {
    self.keychain = keychain
  }

  public convenience init(configuration: AuthConfiguration) {
    self.init(
      keychain: KeychainStore(
        service: configuration.keychainService,
        accessGroup: configuration.keychainAccessGroup
      ))
  }

  public var sessionToken: String? {
    if let token = (try? keychain.get(tokenKey)) ?? nil { return token }
    if let legacy = (try? keychain.get(legacyTokenKey)) ?? nil {
      try? keychain.set(legacy, forKey: tokenKey)
      return legacy
    }
    return storedCookies()?.sessionToken
  }

  public func storedCookies() -> SessionCookies? {
    guard
      let raw = (try? keychain.get(cookiesKey)) ?? nil,
      let data = raw.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(SessionCookies.self, from: data)
  }

  public func cachedUser() -> AuthUser? {
    guard
      let raw = try? keychain.get(userKey),
      let data = raw.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(AuthUser.self, from: data)
  }

  // Write the token last so a partial failure cannot leave a mismatched session.
  public func save(session: AuthSession) throws {
    do {
      if let cookies = session.cookies {
        try keychain.set(try Self.json(cookies), forKey: cookiesKey)
      } else {
        try keychain.delete(cookiesKey)
      }
      if let user = session.user {
        try keychain.set(try Self.json(user), forKey: userKey)
      } else {
        try keychain.delete(userKey)
      }
      try keychain.set(session.token, forKey: tokenKey)
    } catch {
      clear()
      throw error
    }
  }

  func updateCachedUser(_ user: AuthUser) throws {
    try keychain.set(try Self.json(user), forKey: userKey)
  }

  private static func json<Value: Encodable>(_ value: Value) throws -> String {
    let data = try JSONEncoder().encode(value)
    guard let text = String(data: data, encoding: .utf8) else { throw KeychainError.unexpectedData }
    return text
  }

  public func clear() {
    for key in [tokenKey, legacyTokenKey, cookiesKey, userKey] {
      try? keychain.delete(key)
    }
  }
}

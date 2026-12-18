import Foundation
import os

public actor AuthClient {
  public let configuration: AuthConfiguration
  public var baseURL: URL { configuration.baseURL }
  private let store: SessionStore
  private let urlSession: URLSession
  private let logger = Logger(subsystem: "com.hominem.auth", category: "AuthClient")

  public init(
    configuration: AuthConfiguration,
    store: SessionStore? = nil,
    urlSession: URLSession? = nil
  ) {
    self.configuration = configuration
    self.store = store ?? SessionStore(configuration: configuration)
    if let urlSession {
      self.urlSession = urlSession
    } else {
      let config = URLSessionConfiguration.ephemeral
      config.httpCookieStorage = nil
      config.httpShouldSetCookies = false
      config.httpCookieAcceptPolicy = .never
      config.requestCachePolicy = .reloadIgnoringLocalCacheData
      config.timeoutIntervalForRequest = configuration.requestTimeout
      config.timeoutIntervalForResource = configuration.requestTimeout * 2
      self.urlSession = URLSession(configuration: config)
    }
  }

  public init(baseURL: URL, store: SessionStore = SessionStore()) {
    self.configuration = AuthConfiguration(baseURL: baseURL)
    self.store = store
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.httpShouldSetCookies = false
    config.httpCookieAcceptPolicy = .never
    config.requestCachePolicy = .reloadIgnoringLocalCacheData
    config.timeoutIntervalForRequest = 15
    self.urlSession = URLSession(configuration: config)
  }

  public func requestOTP(email: String) async throws {
    let request = try makeRequest(
      path: "email-otp/send-verification-otp",
      method: "POST",
      body: ["email": email, "type": "sign-in"]
    )
    do {
      let (data, response) = try await urlSession.data(for: request)
      try validate(response: response, data: data)
    } catch let error as HominemAuthError {
      throw error
    } catch {
      throw mapNetworkError(error)
    }
  }

  @discardableResult
  public func verifyOTP(email: String, otp: String) async throws -> AuthSession {
    let request = try makeRequest(
      path: "sign-in/email-otp",
      method: "POST",
      body: ["email": email, "otp": otp]
    )
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await urlSession.data(for: request)
    } catch {
      throw mapNetworkError(error)
    }
    do {
      try validate(response: response, data: data)
    } catch let error as HominemAuthError {
      if case .server(let status, let message) = error, status == 400 {
        throw HominemAuthError.invalidOTP(message: message)
      }
      throw error
    }

    // Prefer the SIGNED cookie value; the raw body token is rejected when sent back.
    let payload = try? JSONDecoder().decode(VerifyPayload.self, from: data)
    let nestedToken = (try? JSONDecoder().decode(VerifySessionWrapper.self, from: data))?.session?
      .token
    let cookies = Self.extractCookies(from: response)
    let token = cookies?.sessionToken ?? payload?.token ?? nestedToken
    guard let token else {
      throw HominemAuthError.missingSessionToken
    }
    let session = AuthSession(token: token, user: payload?.user, cookies: cookies)
    do {
      try store.save(session: session)
    } catch let error as KeychainError {
      throw HominemAuthError.keychain(error)
    }
    return session
  }

  public func getSession() async throws -> AuthUser? {
    guard let sentCredentials = cookieHeaderValue() else { return nil }

    let request = try makeRequest(path: "get-session")
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await urlSession.data(for: request)
    } catch {
      throw mapNetworkError(error)
    }
    guard let http = response as? HTTPURLResponse else {
      throw HominemAuthError.server(status: -1, message: nil)
    }
    if http.statusCode == 401 || http.statusCode == 403 {
      clearIfUnchanged(sentCredentials)
      return nil
    }
    try validate(response: response, data: data)
    let payload = try? JSONDecoder().decode(SessionPayload.self, from: data)
    guard let user = payload?.user, payload?.session != nil else {
      clearIfUnchanged(sentCredentials)
      return nil
    }
    guard cookieHeaderValue() == sentCredentials else { return try await getSession() }
    do {
      try store.updateCachedUser(user)
    } catch let error as KeychainError {
      throw HominemAuthError.keychain(error)
    }
    return user
  }

  public func signOut() async throws {
    guard cookieHeaderValue() != nil else {
      store.clear()
      return
    }
    let request = try makeRequest(path: "sign-out", method: "POST")
    do {
      let (data, response) = try await urlSession.data(for: request)
      guard let http = response as? HTTPURLResponse else {
        store.clear()
        throw HominemAuthError.server(status: -1, message: nil)
      }
      if (200..<300).contains(http.statusCode) || (400..<500).contains(http.statusCode) {
        store.clear()
        return
      }
      store.clear()
      throw HominemAuthError.server(
        status: http.statusCode, message: decodeErrorMessage(from: data))
    } catch let error as HominemAuthError {
      throw error
    } catch {
      throw mapNetworkError(error)
    }
  }

  public nonisolated var isAuthenticated: Bool {
    store.sessionToken != nil
  }

  public nonisolated func cachedUser() -> AuthUser? {
    store.cachedUser()
  }

  public func authenticatedRequest(path: String, method: String = "GET") async throws -> Data {
    try await authenticatedRequest(path: path, method: method, body: Optional<Data>.none)
  }

  public func authenticatedRequest<Body: Encodable>(
    path: String,
    method: String = "GET",
    body: Body?
  ) async throws -> Data {
    guard let sentCredentials = cookieHeaderValue() else {
      throw HominemAuthError.notAuthenticated
    }
    guard let url = URL(string: path, relativeTo: baseURL) else {
      throw HominemAuthError.invalidURL
    }
    var request = URLRequest(url: url)
    request.httpMethod = method
    request.timeoutInterval = configuration.requestTimeout
    applyCommonHeaders(to: &request)
    if let body {
      request.httpBody = try JSONEncoder().encode(body)
    }
    do {
      let (data, response) = try await urlSession.data(for: request)
      try validate(response: response, data: data)
      return data
    } catch let error as HominemAuthError {
      if case .server(let status, _) = error, status == 401 {
        clearIfUnchanged(sentCredentials)
        throw HominemAuthError.notAuthenticated
      }
      throw error
    } catch {
      throw mapNetworkError(error)
    }
  }

  private func makeRequest(
    path: String,
    method: String = "GET",
    body: [String: Any]? = nil
  ) throws -> URLRequest {
    guard let url = URL(string: "/api/auth/\(path)", relativeTo: baseURL) else {
      throw HominemAuthError.invalidURL
    }
    var request = URLRequest(url: url)
    request.httpMethod = method
    request.timeoutInterval = configuration.requestTimeout
    applyCommonHeaders(to: &request)
    if let body {
      request.httpBody = try JSONSerialization.data(withJSONObject: body)
    } else if method != "GET" && method != "HEAD" {
      request.httpBody = Data("{}".utf8)
    }
    return request
  }

  private func applyCommonHeaders(to request: inout URLRequest) {
    request.setValue(configuration.origin, forHTTPHeaderField: "Origin")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let userAgent = configuration.userAgent {
      request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    }
    if let cookie = cookieHeaderValue() {
      request.setValue(cookie, forHTTPHeaderField: "Cookie")
    }
  }

  private func cookieHeaderValue() -> String? {
    if let cookies = store.storedCookies() {
      return cookies.headerValue
    }
    guard let token = store.sessionToken else { return nil }
    return "better-auth.session_token=\(token); __Secure-better-auth.session_token=\(token)"
  }

  private func clearIfUnchanged(_ sentCredentials: String) {
    if cookieHeaderValue() == sentCredentials { store.clear() }
  }

  private func validate(response: URLResponse, data: Data) throws {
    guard let http = response as? HTTPURLResponse else {
      throw HominemAuthError.server(status: -1, message: nil)
    }
    guard (200..<300).contains(http.statusCode) else {
      logFailure(status: http.statusCode, url: http.url, data: data)
      if http.statusCode == 429 {
        throw HominemAuthError.rateLimited(retryAfter: retryAfter(from: http))
      }
      throw HominemAuthError.server(
        status: http.statusCode, message: decodeErrorMessage(from: data))
    }
  }

  private func retryAfter(from http: HTTPURLResponse) -> TimeInterval? {
    for (key, value) in http.allHeaderFields {
      guard let key = key as? String,
        key.caseInsensitiveCompare("Retry-After") == .orderedSame,
        let value = value as? String
      else { continue }
      return TimeInterval(value.trimmingCharacters(in: .whitespaces))
    }
    return nil
  }

  private func mapNetworkError(_ error: Error) -> HominemAuthError {
    if let urlError = error as? URLError {
      return .network(underlying: urlError.localizedDescription)
    }
    return .network(underlying: error.localizedDescription)
  }

  private func logFailure(status: Int, url: URL?, data: Data) {
    // Never log cookies, tokens, or emails.
    logger.error(
      "request failed: \(status, privacy: .public) \(url?.path ?? "?", privacy: .public)")
    #if DEBUG
      if let body = String(data: data, encoding: .utf8) {
        logger.debug("error body: \(body, privacy: .private)")
      }
    #endif
  }

  private func decodeErrorMessage(from data: Data) -> String? {
    struct ErrorPayload: Decodable {
      let message: String?
      let error: String?
    }
    guard let payload = try? JSONDecoder().decode(ErrorPayload.self, from: data) else {
      return nil
    }
    return payload.message ?? payload.error
  }

  static let sessionTokenNames = [
    "better-auth.session_token",
    "__Secure-better-auth.session_token",
  ]
  static let sessionDataNames = [
    "better-auth.session_data",
    "__Secure-better-auth.session_data",
  ]

  static func extractCookies(from response: URLResponse) -> SessionCookies? {
    guard let http = response as? HTTPURLResponse,
      let url = http.url
    else { return nil }

    var headerFields: [String: String] = [:]
    for (key, value) in http.allHeaderFields {
      guard let key = key as? String, let value = value as? String else { continue }
      headerFields[key] = value
    }
    let parsed = HTTPCookie.cookies(withResponseHeaderFields: headerFields, for: url)
    var tokenValue: String?
    var tokenName: String?
    var dataValue: String?
    var dataName: String?
    for cookie in parsed {
      if sessionTokenNames.contains(cookie.name), tokenValue == nil {
        tokenValue = cookie.value
        tokenName = cookie.name
      } else if sessionDataNames.contains(cookie.name), dataValue == nil {
        dataValue = cookie.value
        dataName = cookie.name
      }
    }
    if let tokenValue, let tokenName {
      return SessionCookies(
        sessionToken: tokenValue,
        sessionTokenName: tokenName,
        sessionDataName: dataName,
        sessionData: dataValue
      )
    }
    return extractCookiesFallback(headerFields: headerFields)
  }

  private static func extractCookiesFallback(headerFields: [String: String]) -> SessionCookies? {
    var setCookieValues: [String] = []
    for (key, value) in headerFields where key.caseInsensitiveCompare("Set-Cookie") == .orderedSame
    {
      setCookieValues.append(value)
    }
    var found: [String: String] = [:]
    for combined in setCookieValues {
      for part in combined.split(separator: ";") {
        let trimmed = part.trimmingCharacters(in: .whitespacesAndNewlines)
        let pieces = trimmed.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
        guard pieces.count == 2 else { continue }
        let name = pieces[0].trimmingCharacters(in: .whitespaces)
        if (sessionTokenNames + sessionDataNames).contains(name), found[name] == nil {
          found[name] = String(pieces[1])
        }
      }
    }
    let tokenName = sessionTokenNames.first(where: { found[$0] != nil })
    guard let tokenName, let tokenValue = found[tokenName] else { return nil }
    let dataName = sessionDataNames.first(where: { found[$0] != nil })
    return SessionCookies(
      sessionToken: tokenValue,
      sessionTokenName: tokenName,
      sessionDataName: dataName,
      sessionData: dataName.flatMap { found[$0] }
    )
  }
}

private struct VerifyPayload: Decodable {
  let token: String?
  let user: AuthUser?
}

private struct VerifySessionWrapper: Decodable {
  struct NestedSession: Decodable {
    let token: String?
  }
  let session: NestedSession?
}

private struct SessionPayload: Decodable {
  struct Session: Decodable {
    let id: String
  }
  let session: Session?
  let user: AuthUser?
}

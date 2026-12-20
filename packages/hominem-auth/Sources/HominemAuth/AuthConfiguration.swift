import Foundation

public struct AuthConfiguration: Sendable {
  public let baseURL: URL
  public let origin: String
  public let keychainService: String
  public let keychainAccessGroup: String?
  public let requestTimeout: TimeInterval
  public let userAgent: String?

  public init(
    baseURL: URL,
    origin: String? = nil,
    keychainService: String = "com.hominem.auth",
    keychainAccessGroup: String? = nil,
    requestTimeout: TimeInterval = 15,
    userAgent: String? = nil
  ) {
    self.baseURL = baseURL
    self.origin = origin ?? AuthConfiguration.derivedOrigin(from: baseURL)
    self.keychainService = keychainService
    self.keychainAccessGroup = keychainAccessGroup
    self.requestTimeout = requestTimeout
    self.userAgent = userAgent
  }

  public static func derivedOrigin(from url: URL) -> String {
    var components = URLComponents()
    components.scheme = url.scheme?.lowercased() ?? "https"
    components.host = url.host
    if let port = url.port {
      components.port = port
    }
    return components.string ?? url.absoluteString
  }

  public static let localDevelopment = AuthConfiguration(
    baseURL: URL(string: "http://localhost:4040")!
  )

  public static let portlessDevelopment = AuthConfiguration(
    baseURL: URL(string: "https://api.lvh.me:4200")!
  )

  public static let production = AuthConfiguration(
    baseURL: URL(string: "https://api.ponti.io")!
  )
}

import Foundation

extension AuthClient {
  public enum API {
    public static let localDevelopment = AuthConfiguration.localDevelopment.baseURL

    public static let portlessDevelopment = AuthConfiguration.portlessDevelopment.baseURL

    public static let production = AuthConfiguration.production.baseURL
  }
}

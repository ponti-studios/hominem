import Foundation

enum EmailHint {
  static func text(for email: String, valid: Bool) -> String {
    if email.isEmpty { return "Type your email" }
    if email.contains(where: \.isWhitespace) { return "No spaces, please" }
    guard email.contains("@") else { return "Add the @" }
    let domain =
      email.split(separator: "@", omittingEmptySubsequences: false)
      .dropFirst().first.map(String.init) ?? ""
    if domain.isEmpty { return "Now the domain" }
    guard domain.contains(".") else { return "Add the extension, like .com" }
    let fileExtension = domain.components(separatedBy: ".").last ?? ""
    if fileExtension.count < 2 { return "Finish the extension" }
    return valid ? "Looks good. Press enter to send" : "Check the address"
  }

  static func isValid(_ email: String) -> Bool {
    email.range(
      of: #"^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$"#,
      options: [.regularExpression, .caseInsensitive]
    ) != nil
  }
}

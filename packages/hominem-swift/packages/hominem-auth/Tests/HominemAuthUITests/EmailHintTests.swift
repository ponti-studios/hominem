import Testing

@testable import HominemAuthUI

// The hint ladder the hosted login uses, ported from
// `apps/omiro/components/auth/email-hint.ts`.
struct EmailHintTests {
  @Test func emptyEmailAsksForOne() {
    #expect(EmailHint.text(for: "", valid: false) == "Type your email")
  }

  @Test func spacesComeFirst() {
    #expect(EmailHint.text(for: "me @example.com", valid: false) == "No spaces, please")
  }

  @Test func missingAt() {
    #expect(EmailHint.text(for: "me.example.com", valid: false) == "Add the @")
  }

  @Test func missingDomain() {
    #expect(EmailHint.text(for: "me@", valid: false) == "Now the domain")
  }

  @Test func missingExtension() {
    #expect(EmailHint.text(for: "me@example", valid: false) == "Add the extension, like .com")
  }

  @Test func shortExtension() {
    #expect(EmailHint.text(for: "me@example.c", valid: false) == "Finish the extension")
    #expect(EmailHint.text(for: "me@example.", valid: false) == "Finish the extension")
  }

  @Test func completeAddress() {
    let ready = EmailHint.text(for: "me@example.com", valid: true)
    #expect(ready == "Looks good. Press enter to send")
    #expect(EmailHint.text(for: "me@example.com", valid: false) == "Check the address")
  }

  @Test func validationMatchesTheController() {
    #expect(EmailHint.isValid("me@example.com"))
    #expect(EmailHint.isValid("ME@example.co.uk"))
    #expect(!EmailHint.isValid("me@example"))
    #expect(!EmailHint.isValid("me.example.com"))
    #expect(!EmailHint.isValid("me @example.com"))
  }
}

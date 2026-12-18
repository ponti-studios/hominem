import HominemAuth
import SwiftUI

/// Email/OTP sign-in sheet for the Hominem API, on the studio's sand identity.
/// Two steps:
///   1. enter email → request a code
///   2. enter the 6-digit code → verify
///
/// In non-prod (`NODE_ENV != production`) the API uses a scripted email
/// provider — read the code from `~/.hominem/scripted-mailbox.jsonl`.
/// In prod a real 6-digit code is emailed via Resend.
@available(iOS 17, macOS 14, *)
public struct SignInView: View {
  private static let codeLength = 6

  @Bindable var controller: AuthController
  @Environment(\.dismiss) private var dismiss
  @Environment(\.colorScheme) private var colorScheme

  @State private var email = ""
  @State private var otp = ""
  @State private var step: Step = .email
  @FocusState private var focusedField: Field?
  @AccessibilityFocusState private var errorFocused: Bool

  private enum Step {
    case email
    case otp
  }

  private enum Field {
    case email
    case otp
  }

  public init(controller: AuthController) {
    self.controller = controller
  }

  private var theme: PontiTokens.ColorTheme {
    PontiTokens.theme(for: colorScheme)
  }

  private var emailIsValid: Bool {
    EmailHint.isValid(email)
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 24) {
      wordmark
      if step == .email {
        emailStep
      } else {
        codeStep
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(24)
    #if os(macOS)
      .frame(width: 380)
    #endif
    .background(theme.background)
    .presentationBackground(theme.background)
    .onAppear { focusedField = (step == .email ? .email : .otp) }
    .onChange(of: controller.errorMessage) { _, message in
      errorFocused = message != nil
    }
  }

  private var wordmark: some View {
    HStack(spacing: 10) {
      Image("HominemMark", bundle: .module)
        .resizable()
        .scaledToFit()
        .frame(width: 44, height: 40)
        .accessibilityHidden(true)
      Text("Hominem")
        .font(.system(size: 17, weight: .semibold))
        .tracking(-0.2)
        .foregroundStyle(theme.textPrimary)
    }
  }

  private var emailStep: some View {
    VStack(alignment: .leading, spacing: 24) {
      Text("Sign in")
        .font(.largeTitle.bold())
        .foregroundStyle(theme.textPrimary)
        .accessibilityAddTraits(.isHeader)

      VStack(alignment: .leading, spacing: 8) {
        Text("Email address")
          .font(.callout)
          .foregroundStyle(theme.textSecondary)
        emailField
        Text(EmailHint.text(for: email, valid: emailIsValid))
          .font(.caption)
          .foregroundStyle(theme.textSecondary)
      }

      if let errorMessage = controller.errorMessage {
        errorRow(errorMessage)
      }

      primaryButton("Send me a code", ready: emailIsValid) {
        Task { await sendCode() }
      }
    }
  }

  private var codeStep: some View {
    VStack(alignment: .leading, spacing: 20) {
      (Text("We sent a six-digit code to ")
        + Text(email).fontWeight(.semibold).foregroundStyle(theme.textPrimary) + Text("."))
        .font(.body)
        .foregroundStyle(theme.textSecondary)

      codeTiles

      if let errorMessage = controller.errorMessage {
        errorRow(errorMessage)
      }

      primaryButton("Verify", ready: otp.count == Self.codeLength) {
        Task { await verify() }
      }

      resendRow
    }
  }

  private var emailField: some View {
    TextField(
      "Email address",
      text: $email,
      prompt: Text("you@example.com").foregroundStyle(theme.textSecondary)
    )
    .textFieldStyle(.plain)
    .font(.title3)
    .foregroundStyle(theme.textPrimary)
    .padding(.horizontal, 16)
    .frame(height: 56)
    .background(theme.card, in: RoundedRectangle(cornerRadius: PontiTokens.Radius.control))
    .overlay {
      fieldBorder(focused: focusedField == .email)
    }
    .focused($focusedField, equals: .email)
    .autocorrectionDisabled()
    .onSubmit { Task { await sendCode() } }
    .accessibilityLabel("Email address")
    #if os(iOS)
      .textInputAutocapitalization(.never)
      .keyboardType(.emailAddress)
      .textContentType(.emailAddress)
    #endif
  }

  /// One hidden field behind six tiles: iOS can autofill a one-time code into
  /// it, and the tiles only mirror what it holds.
  private var codeTiles: some View {
    ZStack {
      TextField("", text: $otp)
        .focused($focusedField, equals: .otp)
        .frame(width: 1, height: 1)
        .opacity(0)
        .autocorrectionDisabled()
        .onSubmit { Task { await verify() } }
        .onChange(of: otp) { _, newValue in
          let digits = String(newValue.filter(\.isNumber).prefix(Self.codeLength))
          if digits != newValue { otp = digits }
          if digits.count == Self.codeLength { Task { await verify() } }
        }
        .accessibilityHidden(true)
        #if os(iOS)
          .keyboardType(.numberPad)
          .textContentType(.oneTimeCode)
        #endif

      HStack(spacing: 8) {
        ForEach(0..<Self.codeLength, id: \.self) { index in
          tile(at: index)
        }
      }
      .contentShape(Rectangle())
      .onTapGesture { focusedField = .otp }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Six-digit verification code")
      .accessibilityValue("\(otp.count) of \(Self.codeLength) digits entered")
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { focusedField = .otp }
    }
  }

  private func tile(at index: Int) -> some View {
    let digits = Array(otp)
    let digit = index < digits.count ? String(digits[index]) : ""
    let isFocused = focusedField == .otp && index == min(otp.count, Self.codeLength - 1)
    return Text(digit)
      .font(.title2.weight(.semibold))
      .monospacedDigit()
      .foregroundStyle(theme.textPrimary)
      .frame(maxWidth: .infinity)
      .frame(height: 56)
      .background(theme.card, in: RoundedRectangle(cornerRadius: PontiTokens.Radius.control))
      .overlay {
        fieldBorder(focused: isFocused)
      }
  }

  private var resendRow: some View {
    HStack(spacing: 20) {
      TimelineView(.periodic(from: .now, by: 1)) { context in
        let seconds = resendSecondsLeft(at: context.date)
        ZStack {
          // The widest the label ever gets sizes the button, so the countdown
          // ticking down never nudges the two links around.
          Text("Resend code in \(Int(controller.resendCooldown.rounded(.up)))s")
            .font(.callout.weight(.semibold))
            .hidden()
          Button {
            Task { await resend() }
          } label: {
            Text(seconds > 0 ? "Resend code in \(seconds)s" : "Resend code")
              .font(.callout.weight(.semibold))
              .foregroundStyle(seconds > 0 ? theme.textSecondary : theme.primary)
          }
          .buttonStyle(PressScaleStyle())
          .disabled(controller.isBusy || seconds > 0)
          .accessibilityLabel(seconds > 0 ? "Resend code in \(seconds) seconds" : "Resend code")
        }
      }

      Button {
        changeEmail()
      } label: {
        Text("Change email")
          .font(.callout.weight(.semibold))
          .foregroundStyle(theme.primary)
      }
      .buttonStyle(PressScaleStyle())
      .disabled(controller.isBusy)
      .accessibilityLabel("Change email")
    }
    .frame(maxWidth: .infinity)
  }

  private func primaryButton(
    _ title: String,
    ready: Bool,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      Text(title)
        .font(.body.weight(.semibold))
        .foregroundStyle(ready ? theme.primaryForeground : theme.primary)
        .frame(maxWidth: .infinity)
        .frame(height: 52)
        .background(
          ready ? theme.primary : theme.secondary,
          in: RoundedRectangle(cornerRadius: PontiTokens.Radius.control)
        )
    }
    .buttonStyle(PressScaleStyle())
    .disabled(controller.isBusy)
    .accessibilityLabel(title)
  }

  private func errorRow(_ message: String) -> some View {
    Text(message)
      .font(.callout)
      .foregroundStyle(theme.textDestructive)
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 14)
      .padding(.vertical, 12)
      .background(
        theme.destructiveSubtle,
        in: RoundedRectangle(cornerRadius: PontiTokens.Radius.control)
      )
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Sign-in error: \(message)")
      .accessibilityFocused($errorFocused)
  }

  /// Focus is one crisp outline, never a halo.
  private func fieldBorder(focused: Bool) -> some View {
    RoundedRectangle(cornerRadius: PontiTokens.Radius.control)
      .strokeBorder(focused ? theme.focusRing : theme.controlBorder, lineWidth: 1)
  }

  private func resendSecondsLeft(at date: Date) -> Int {
    guard let availableAt = controller.resendAvailableAt else { return 0 }
    return max(0, Int(availableAt.timeIntervalSince(date).rounded(.up)))
  }

  private func sendCode() async {
    if await controller.requestOTP(email: email) {
      step = .otp
      focusedField = .otp
    } else {
      focusedField = .email
    }
  }

  private func resend() async {
    await controller.requestOTP(email: email)
  }

  private func verify() async {
    if await controller.verifyOTP(email: email, otp: otp) {
      dismiss()
    } else {
      focusedField = .otp
    }
  }

  private func changeEmail() {
    otp = ""
    step = .email
    controller.clearError()
    focusedField = .email
  }
}

private struct PressScaleStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.96 : 1)
      .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
  }
}

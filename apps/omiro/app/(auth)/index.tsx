import { SignInScreen, type OtpStatus } from '@ponti-studios/ui/native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FeatureErrorBoundary } from '~/components/error-boundary/FeatureErrorBoundary';
import { fontFamilies } from '~/components/theme';
import { CHAT_AUTH_CONFIG } from '~/config/auth';
import { errorHaptic, successHaptic, tapHaptic } from '~/services/auth/auth-haptics';
import { useAuth } from '~/services/auth/auth-provider';
import { useSignInHold } from '~/services/auth/sign-in-hold';
import { useLoginFlow } from '~/services/auth/use-login-flow';
import { posthog } from '~/services/posthog';
import t from '~/translations';

const CODE_LENGTH = 6;

function AuthScreen() {
  const { isSignedIn, requestEmailOtp, verifyEmailOtp } = useAuth();
  const isHoldingSignIn = useSignInHold();
  const insets = useSafeAreaInsets();
  const { email: linkEmail, token: linkToken } = useLocalSearchParams<{
    email?: string;
    token?: string;
  }>();

  const flow = useLoginFlow({
    requestEmailOtp,
    verifyEmailOtp,
    linkEmail,
    linkToken,
    onLinkOpened: useCallback(() => posthog.capture('auth_verify_link_opened'), []),
  });

  const isCode = flow.step === 'code';

  useEffect(() => {
    posthog.capture('auth_screen_viewed');
  }, []);

  useEffect(() => {
    if (isCode) {
      posthog.capture('auth_verify_screen_viewed');
    }
  }, [isCode]);

  useEffect(() => {
    if (flow.codeError) {
      errorHaptic();
    }
  }, [flow.codeError]);

  useEffect(() => {
    if (flow.succeeded) {
      successHaptic();
    }
  }, [flow.succeeded]);

  const handleSendCode = useCallback(() => {
    posthog.capture('auth_send_code_pressed');
    tapHaptic();
    void flow.sendCode().then((result) => {
      if (result === 'invalid') {
        posthog.capture('auth_email_invalid');
      }
      if (result !== 'sent') {
        errorHaptic();
      }
    });
  }, [flow]);

  const handleChangeEmail = useCallback(() => {
    posthog.capture('auth_change_email_pressed');
    flow.changeEmail();
  }, [flow]);

  const handleCodeChange = useCallback(
    (value: string) => {
      if (value.length === CODE_LENGTH) {
        posthog.capture('auth_verify_pressed');
      }
      flow.setCode(value);
    },
    [flow],
  );

  const otpStatus: OtpStatus = flow.succeeded
    ? 'success'
    : flow.isVerifying
      ? 'checking'
      : flow.codeError
        ? 'error'
        : 'idle';

  if (isSignedIn && !flow.succeeded && !isHoldingSignIn) {
    return <Redirect href={CHAT_AUTH_CONFIG.defaultPostAuthDestination} />;
  }

  return (
    <SignInScreen
      step={flow.step}
      email={flow.email}
      code={flow.code}
      onEmailChange={flow.setEmail}
      onCodeChange={handleCodeChange}
      onSendCode={handleSendCode}
      onVerify={flow.verify}
      onChangeEmail={handleChangeEmail}
      onResend={flow.resend}
      resendSeconds={flow.resendSecondsLeft}
      busy={flow.isSendingCode || flow.isVerifying || flow.isResending}
      problem={isCode ? flow.codeError : flow.emailError}
      emailValid={flow.isEmailReady}
      otpStatus={otpStatus}
      fonts={{ display: fontFamilies.serifMedium, sans: fontFamilies.sans }}
      topInset={insets.top}
      bottomInset={insets.bottom}
      copy={{
        signInTitle: t.auth.signIn.title,
        emailLabel: t.auth.emailEntry.emailLabel,
        emailPlaceholder: t.auth.emailEntry.emailPlaceholder,
        sendCode: t.auth.emailEntry.sendCodeA11y,
        sentTo: t.auth.verify.sentToBefore,
        verify: t.auth.verify.verifyButton,
        resendIn: t.auth.verify.resendIn,
        resend: t.auth.verify.resendButton,
        changeEmail: t.auth.verify.useDifferentEmail,
        codeAccessibilityLabel: t.auth.verify.oneTimeVerificationCodeA11y,
        hints: t.auth.emailEntry.hints,
      }}
    />
  );
}

const AuthWithErrorBoundary = () => (
  <FeatureErrorBoundary featureName="Auth">
    <AuthScreen />
  </FeatureErrorBoundary>
);

export default AuthWithErrorBoundary;

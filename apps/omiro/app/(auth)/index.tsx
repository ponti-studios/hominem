import { SignInScreen } from '@ponti-studios/rnkit';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { FeatureErrorBoundary } from '~/components/error-boundary/FeatureErrorBoundary';
import { CHAT_AUTH_CONFIG } from '~/config/auth';
import { errorHaptic, successHaptic, tapHaptic } from '~/services/auth/auth-haptics';
import { useAuth } from '~/services/auth/auth-provider';
import { useSignInHold } from '~/services/auth/sign-in-hold';
import { useLoginFlow } from '~/services/auth/use-login-flow';
import { posthog } from '~/services/posthog';
import t from '~/translations';

function AuthScreen() {
  const { isSignedIn, requestEmailOtp, verifyEmailOtp } = useAuth();
  const isHoldingSignIn = useSignInHold();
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
  useEffect(() => {
    posthog.capture('auth_screen_viewed');
  }, []);
  useEffect(() => {
    if (flow.step === 'code') {
      posthog.capture('auth_verify_screen_viewed');
    }
  }, [flow.step]);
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
  if (isSignedIn && !flow.succeeded && !isHoldingSignIn) {
    return <Redirect href={CHAT_AUTH_CONFIG.defaultPostAuthDestination} />;
  }
  return (
    <SignInScreen
      step={flow.step}
      email={flow.email}
      code={flow.code}
      busy={flow.isSendingCode || flow.isVerifying || flow.isResending || flow.succeeded}
      problem={flow.step === 'email' ? flow.emailError : flow.codeError}
      onEmailChange={flow.setEmail}
      onCodeChange={(value) => {
        if (value.replace(/\D/g, '').length === 6) {
          posthog.capture('auth_verify_pressed');
        }
        flow.setCode(value);
      }}
      onSendCode={() => {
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
      }}
      onVerify={() => {
        if (flow.code.length === 6) {
          flow.setCode(flow.code);
        }
      }}
      onChangeEmail={() => {
        posthog.capture('auth_change_email_pressed');
        flow.changeEmail();
      }}
      onResend={() => {
        posthog.capture('auth_resend_code_pressed');
        void flow.resend();
      }}
      resendDisabled={flow.resendSecondsLeft > 0}
      resendLabel={
        flow.resendSecondsLeft > 0
          ? t.auth.verify.resendIn(flow.resendSecondsLeft)
          : t.auth.verify.resendButton
      }
    />
  );
}

export default function AuthWithErrorBoundary() {
  return (
    <FeatureErrorBoundary featureName="Auth">
      <AuthScreen />
    </FeatureErrorBoundary>
  );
}

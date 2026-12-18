// @jsxImportSource react
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';

import {
  AuthAlert,
  AuthCardCopy,
  AuthContent,
  AuthHeading,
  AuthPrimaryButton,
  AuthSecondaryButton,
  AuthSecondaryLink,
  AuthShell,
  AuthTitle,
} from './auth-shell';
import { EmailSendForm } from './email-send-form';
import { OtpField } from './otp-field';

type LoginPageProps = {
  email: string;
  error?: string;
  resumeQuery: string;
  step: 'email' | 'otp';
  app?: string;
  signedOut?: boolean;
};

function SignedOutNotice({ app }: { app?: string }) {
  return (
    <p
      className="m-0 rounded-[10px] bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] px-4 py-3.5 text-sm leading-normal text-foreground"
      role="status"
    >
      <strong className="block font-semibold">You're signed out{app ? ` of ${app}` : ''}</strong>
      Your session on this browser has been cleared.
    </p>
  );
}

function ContinuingNotice({ app }: { app: string }) {
  return (
    <p className="m-0 self-start rounded-full bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] px-3 py-1.5 text-[13px] font-medium text-foreground">
      Continuing to {app}
    </p>
  );
}

function LoginHeadingCopy({
  email,
  isOtpStep,
  signedOut,
  app,
}: {
  email: string;
  isOtpStep: boolean;
  signedOut: boolean;
  app?: string;
}) {
  if (isOtpStep) {
    return (
      <>
        We sent a six-digit code to{' '}
        <strong className="font-semibold text-foreground">{email}</strong>. It's good for a few
        minutes.
      </>
    );
  }
  if (signedOut) return <>Switching accounts? Enter the email you want to use.</>;
  if (app) return <>{`We'll send a six-digit code, then take you straight back to ${app}.`}</>;
  return <>Enter your email and we'll send you a six-digit code. No password to remember.</>;
}

function LoginHeading({
  email,
  isOtpStep,
  signedOut,
  app,
}: {
  email: string;
  isOtpStep: boolean;
  signedOut: boolean;
  app?: string;
}) {
  const title = isOtpStep ? 'Check your email' : signedOut ? 'Sign back in' : 'Sign in';
  return (
    <AuthHeading>
      <AuthTitle>{title}</AuthTitle>
      <AuthCardCopy>
        <LoginHeadingCopy app={app} email={email} isOtpStep={isOtpStep} signedOut={signedOut} />
      </AuthCardCopy>
    </AuthHeading>
  );
}

function OtpStepForm({
  digits,
  email,
  error,
  onDigitsChange,
  otpFormRef,
  resumeQuery,
}: {
  digits: string;
  email: string;
  error?: string;
  onDigitsChange: (digits: string) => void;
  otpFormRef: RefObject<HTMLFormElement | null>;
  resumeQuery: string;
}) {
  return (
    <form
      action="/login/verify"
      className="flex flex-col gap-5"
      data-error={error ? true : undefined}
      method="post"
      ref={otpFormRef}
    >
      <input name="resume" type="hidden" value={resumeQuery} />
      <input name="email" type="hidden" value={email} />
      <input name="otp" type="hidden" value={digits} />
      <OtpField onDigitsChange={onDigitsChange} />
      <AuthPrimaryButton>Verify</AuthPrimaryButton>
    </form>
  );
}

function OtpActions({
  changeEmailUrl,
  email,
  resumeQuery,
}: {
  changeEmailUrl: string;
  email: string;
  resumeQuery: string;
}) {
  return (
    <div className="flex items-center gap-5">
      <form action="/login/send" method="post">
        <input name="resume" type="hidden" value={resumeQuery} />
        <input name="email" type="hidden" value={email} />
        <AuthSecondaryButton type="submit">Resend code</AuthSecondaryButton>
      </form>
      <AuthSecondaryLink href={changeEmailUrl}>Use a different email</AuthSecondaryLink>
    </div>
  );
}

export function LoginPage({
  email: initialEmail,
  error,
  resumeQuery,
  step,
  app,
  signedOut = false,
}: LoginPageProps) {
  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState('');
  const isOtpStep = step === 'otp';
  const otpFormRef = useRef<HTMLFormElement | null>(null);

  // Sixth digit typed or pasted: send it, no Verify click needed.
  useEffect(() => {
    if (isOtpStep && digits.length === 6) otpFormRef.current?.requestSubmit();
  }, [digits, isOtpStep]);

  const changeEmailUrl = useMemo(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('step', 'email');
    return url.toString();
  }, []);

  return (
    <AuthShell>
      <AuthContent>
        {signedOut && !isOtpStep ? <SignedOutNotice app={app} /> : null}
        {app && !signedOut && !isOtpStep ? <ContinuingNotice app={app} /> : null}
        <LoginHeading app={app} email={email} isOtpStep={isOtpStep} signedOut={signedOut} />
        {error ? <AuthAlert>{error}</AuthAlert> : null}
        {isOtpStep ? (
          <OtpStepForm
            digits={digits}
            email={email}
            error={error}
            onDigitsChange={setDigits}
            otpFormRef={otpFormRef}
            resumeQuery={resumeQuery}
          />
        ) : (
          <EmailSendForm
            email={email}
            error={error}
            onEmailChange={setEmail}
            resumeQuery={resumeQuery}
          />
        )}
        {isOtpStep ? (
          <OtpActions changeEmailUrl={changeEmailUrl} email={email} resumeQuery={resumeQuery} />
        ) : null}
      </AuthContent>
    </AuthShell>
  );
}

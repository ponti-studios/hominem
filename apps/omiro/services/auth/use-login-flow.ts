import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { setSignInHold } from '~/services/auth/sign-in-hold';
import { useEmailAuth } from '~/services/auth/use-email-auth';
import { isValidEmail, normalizeEmail, normalizeOtp } from '~/services/auth/validation';
import t from '~/translations';

export const RESEND_COOLDOWN_SECONDS = 30;
export const SUCCESS_HOLD_MS = 1200;
const CODE_LENGTH = 6;

type LoginStep = 'email' | 'code';
export type SendCodeResult = 'sent' | 'empty' | 'invalid' | 'failed';

interface LoginFlowOptions {
  requestEmailOtp: (email: string) => Promise<void>;
  verifyEmailOtp: (input: { email: string; otp: string }) => Promise<void>;
  linkEmail?: string;
  linkToken?: string;
  onLinkOpened?: () => void;
}

export function useLoginFlow({
  requestEmailOtp,
  verifyEmailOtp,
  linkEmail,
  linkToken,
  onLinkOpened,
}: LoginFlowOptions) {
  const linkInput = useMemo(() => resolveLinkInput(linkEmail, linkToken), [linkEmail, linkToken]);
  const [step, setStep] = useState<LoginStep>(linkInput ? 'code' : 'email');
  const [email, setEmailState] = useState(linkInput?.email ?? '');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [codeErrorVisible, setCodeErrorVisible] = useState(false);
  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);
  const linkSubmitKeyRef = useRef<string | null>(null);
  // A code works once, so checking again after success would only come back rejected.
  const verifiedRef = useRef(false);

  const auth = useEmailAuth({
    verifyOtp: async (verifiedEmail, code) => {
      if (verifiedRef.current) {
        return;
      }
      setSignInHold(true);
      try {
        await verifyEmailOtp({ email: verifiedEmail, otp: normalizeOtp(code) });
      } catch (error) {
        setSignInHold(false);
        setCodeErrorVisible(true);
        throw error;
      }
      verifiedRef.current = true;
      setSucceeded(true);
    },
    resendOtp: async (resendEmail) => {
      await requestEmailOtp(resendEmail);
      setResendSecondsLeft(RESEND_COOLDOWN_SECONDS);
    },
  });
  const { handleVerifyOtp, setError: setCodeError, setOtp } = auth;
  const normalizedEmail = normalizeEmail(email);
  const [handledLinkKey, setHandledLinkKey] = useState<string | null>(null);
  if (linkInput && handledLinkKey !== linkInput.key) {
    setHandledLinkKey(linkInput.key);
    setOtp(linkInput.token);
  }

  useEffect(() => {
    if (!linkInput || linkSubmitKeyRef.current === linkInput.key) {
      return;
    }
    linkSubmitKeyRef.current = linkInput.key;
    onLinkOpened?.();
    void handleVerifyOtp(linkInput.email, linkInput.token);
  }, [handleVerifyOtp, linkInput, onLinkOpened]);

  useEffect(() => {
    if (!succeeded) {
      return;
    }
    const id = setTimeout(() => setSignInHold(false), SUCCESS_HOLD_MS);
    return () => clearTimeout(id);
  }, [succeeded]);

  useEffect(() => () => setSignInHold(false), []);

  useEffect(() => {
    if (resendSecondsLeft <= 0) {
      return;
    }
    const id = setTimeout(() => setResendSecondsLeft((seconds) => seconds - 1), 1000);
    return () => clearTimeout(id);
  }, [resendSecondsLeft]);

  const setEmail = useCallback((value: string) => {
    setEmailState(value);
    setEmailError(null);
  }, []);

  const sendCode = useCallback(async (): Promise<SendCodeResult> => {
    if (!normalizedEmail) {
      setEmailError(t.auth.emailEntry.emailRequiredError);
      return 'empty';
    }
    if (!isValidEmail(normalizedEmail)) {
      setEmailError(t.auth.emailEntry.emailInvalidError);
      return 'invalid';
    }

    try {
      setIsSendingCode(true);
      await requestEmailOtp(normalizedEmail);
      setCodeError(null);
      setOtp('');
      setResendSecondsLeft(RESEND_COOLDOWN_SECONDS);
      setStep('code');
      return 'sent';
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : t.auth.emailEntry.sendFailedError);
      return 'failed';
    } finally {
      setIsSendingCode(false);
    }
  }, [normalizedEmail, requestEmailOtp, setCodeError, setOtp]);

  const setCode = useCallback(
    (value: string) => {
      const code = normalizeOtp(value).slice(0, CODE_LENGTH);
      setOtp(code);
      setCodeErrorVisible(false);
      if (code.length === CODE_LENGTH) {
        void handleVerifyOtp(normalizedEmail, code);
      }
    },
    [handleVerifyOtp, normalizedEmail, setOtp],
  );

  const changeEmail = useCallback(() => {
    setStep('email');
    setOtp('');
    setCodeError(null);
    setCodeErrorVisible(false);
    setResendSecondsLeft(0);
  }, [setCodeError, setOtp]);

  const resend = useCallback(() => auth.handleResendOtp(normalizedEmail), [auth, normalizedEmail]);

  const verify = useCallback(() => {
    void handleVerifyOtp(normalizedEmail);
  }, [handleVerifyOtp, normalizedEmail]);

  return {
    step,
    email,
    setEmail,
    normalizedEmail,
    isEmailReady: isValidEmail(normalizedEmail),
    emailError,
    isSendingCode,
    sendCode,
    code: auth.otp,
    setCode,
    verify,
    codeError: codeErrorVisible ? auth.error : null,
    isVerifying: auth.isSubmitting,
    isResending: auth.isResending,
    succeeded,
    changeEmail,
    resend,
    resendSecondsLeft,
  };
}

function resolveLinkInput(email: string | undefined, token: string | undefined) {
  const linkEmail = normalizeEmail(email ?? '');
  const linkToken = normalizeOtp(token ?? '');
  if (!linkEmail || linkToken.length !== CODE_LENGTH) {
    return null;
  }
  return { email: linkEmail, token: linkToken, key: `${linkEmail}:${linkToken}` };
}

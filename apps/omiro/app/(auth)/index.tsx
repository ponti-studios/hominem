import { Redirect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthMark } from '~/components/auth/AuthMark';
import { emailHint } from '~/components/auth/email-hint';
import { OtpTiles, type OtpStatus } from '~/components/auth/OtpTiles';
import { AUTH_RADIUS, useAuthColors, type AuthColors } from '~/components/auth/palette';
import { FeatureErrorBoundary } from '~/components/error-boundary/FeatureErrorBoundary';
import { fontFamilies, withAlpha } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { CHAT_AUTH_CONFIG } from '~/config/auth';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { errorHaptic, successHaptic, tapHaptic } from '~/services/auth/auth-haptics';
import { useAuth } from '~/services/auth/auth-provider';
import { useSignInHold } from '~/services/auth/sign-in-hold';
import { RESEND_COOLDOWN_SECONDS, useLoginFlow } from '~/services/auth/use-login-flow';
import { useLaunchPhase } from '~/services/launch/launch-phase';
import { posthog } from '~/services/posthog';
import t from '~/translations';

const CODE_LENGTH = 6;
const FOCUS_DELAY_MS = 250;

function AuthScreen() {
  const { isSignedIn, requestEmailOtp, verifyEmailOtp } = useAuth();
  const isHoldingSignIn = useSignInHold();
  const launchPhase = useLaunchPhase();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const colors = useAuthColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
  const emailInputRef = useRef<TextInputInstance>(null);
  const isCodeRef = useRef(flow.step === 'code');
  const [emailFocused, setEmailFocused] = useState(false);

  const isCode = flow.step === 'code';
  const isCodeComplete = flow.code.length === CODE_LENGTH;
  // The launch overlay holds the screen until it hands the mascot over, so the form keeps its
  // keyboard to itself until then.
  const revealed = launchPhase === 'done';
  const message = isCode ? flow.codeError : flow.emailError;

  useEffect(() => {
    isCodeRef.current = isCode;
  }, [isCode]);

  useEffect(() => {
    posthog.capture('auth_screen_viewed');
  }, []);

  useEffect(() => {
    if (isCode) {
      posthog.capture('auth_verify_screen_viewed');
    }
  }, [isCode]);

  useEffect(() => {
    if (!revealed) {
      return;
    }
    // A link that opens on the code step leaves the code field to focus itself.
    if (isCodeRef.current) {
      return;
    }
    const id = setTimeout(
      () => emailInputRef.current?.focus(),
      reducedMotion ? 100 : FOCUS_DELAY_MS,
    );
    return () => clearTimeout(id);
  }, [reducedMotion, revealed]);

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
    setTimeout(() => emailInputRef.current?.focus(), FOCUS_DELAY_MS);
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

  const codeStatus: OtpStatus = flow.succeeded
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
    <KeyboardAwareScrollView
      testID="auth-screen"
      bottomOffset={24}
      contentContainerStyle={[
        styles.page,
        { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 32 },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={{ backgroundColor: colors.background }}
    >
      <View style={styles.column}>
        <AuthMark />
        <Animated.View
          key={isCode ? 'code' : 'email'}
          entering={reducedMotion ? undefined : FadeIn.duration(220)}
          style={styles.section}
        >
          <View style={styles.heading}>
            {isCode ? (
              <Text style={styles.body}>
                {t.auth.verify.sentToBefore}
                <Text style={styles.strong}>{flow.normalizedEmail}</Text>.
              </Text>
            ) : (
              <Text style={styles.title}>{t.auth.signIn.title}</Text>
            )}
          </View>

          {message ? (
            <View
              testID={isCode ? 'auth-otp-message' : 'auth-email-message'}
              accessibilityLiveRegion="polite"
              style={styles.alert}
            >
              <Text style={styles.alertText}>{message}</Text>
            </View>
          ) : null}

          {isCode ? (
            <View style={styles.codeForm}>
              <OtpTiles
                accessibilityLabel={t.auth.verify.oneTimeVerificationCodeA11y}
                editable={!flow.isVerifying && !flow.isResending && !flow.succeeded}
                onChangeText={handleCodeChange}
                status={codeStatus}
                value={flow.code}
              />
              <Pressable
                testID="auth-verify-otp"
                accessibilityRole="button"
                accessibilityState={{
                  busy: flow.isVerifying,
                  disabled: !isCodeComplete || flow.isVerifying || flow.succeeded,
                }}
                disabled={!isCodeComplete || flow.isVerifying || flow.succeeded}
                onPress={() => {
                  posthog.capture('auth_verify_pressed');
                  flow.verify();
                }}
                style={({ pressed }) => [
                  styles.primary,
                  (!isCodeComplete || flow.isVerifying || flow.succeeded) && styles.primaryIdle,
                  pressed && styles.primaryPressed,
                ]}
              >
                {flow.isVerifying ? (
                  <ActivityIndicator color={colors.primaryText} />
                ) : (
                  <Text
                    style={[
                      styles.primaryLabel,
                      (!isCodeComplete || flow.succeeded) && styles.primaryLabelIdle,
                    ]}
                  >
                    {t.auth.verify.verifyButton}
                  </Text>
                )}
              </Pressable>
              {flow.succeeded ? null : (
                <View style={styles.links}>
                  <Pressable
                    testID="auth-resend-otp"
                    accessibilityLabel={t.auth.verify.resendA11y}
                    accessibilityRole="button"
                    accessibilityState={{
                      busy: flow.isResending,
                      disabled: flow.isResending || flow.isVerifying || flow.resendSecondsLeft > 0,
                    }}
                    disabled={flow.isResending || flow.isVerifying || flow.resendSecondsLeft > 0}
                    onPress={() => {
                      posthog.capture('auth_resend_code_pressed');
                      void flow.resend();
                    }}
                    style={styles.linkButton}
                  >
                    {/* The widest the label ever gets sizes the button, so the countdown ticking
                        down never nudges the two links around. */}
                    <Text
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={[styles.link, styles.linkMeasure]}
                    >
                      {t.auth.verify.resendIn(RESEND_COOLDOWN_SECONDS)}
                    </Text>
                    <Text
                      style={[
                        styles.link,
                        styles.linkLabel,
                        flow.resendSecondsLeft > 0 && styles.linkMuted,
                      ]}
                    >
                      {flow.resendSecondsLeft > 0
                        ? t.auth.verify.resendIn(flow.resendSecondsLeft)
                        : t.auth.verify.resendButton}
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="auth-change-email"
                    accessibilityLabel={t.auth.verify.useDifferentEmailA11y}
                    accessibilityRole="button"
                    disabled={flow.isVerifying || flow.succeeded}
                    onPress={handleChangeEmail}
                    style={styles.linkButton}
                  >
                    <Text style={styles.link}>{t.auth.verify.useDifferentEmail}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.label}>{t.auth.emailEntry.emailLabel}</Text>
              <View
                style={[
                  styles.pill,
                  emailFocused && styles.pillFocused,
                  flow.emailError ? styles.pillError : null,
                ]}
              >
                <TextInput
                  ref={emailInputRef}
                  testID="auth-email-input"
                  accessibilityLabel={t.auth.emailEntry.emailLabel}
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  editable={!flow.isSendingCode}
                  keyboardType="email-address"
                  onBlur={() => {
                    setEmailFocused(false);
                    if (flow.email.trim()) {
                      posthog.capture('auth_email_entered', { valid: flow.isEmailReady });
                    }
                  }}
                  onChangeText={flow.setEmail}
                  onFocus={() => setEmailFocused(true)}
                  onSubmitEditing={handleSendCode}
                  placeholder={t.auth.emailEntry.emailPlaceholder}
                  placeholderTextColor={withAlpha(colors.muted, 0.7)}
                  returnKeyType="send"
                  selectionColor={withAlpha(colors.primary, 0.3)}
                  style={styles.input}
                  textContentType="emailAddress"
                  value={flow.email}
                />
                <View style={[styles.go, flow.isEmailReady ? styles.goReady : styles.goIdle]}>
                  <Pressable
                    testID="auth-send-otp"
                    accessibilityLabel={t.auth.emailEntry.sendCodeA11y}
                    accessibilityRole="button"
                    accessibilityState={{
                      busy: flow.isSendingCode,
                      disabled: flow.isSendingCode,
                    }}
                    disabled={flow.isSendingCode}
                    onPress={handleSendCode}
                    style={styles.goTouch}
                  >
                    {flow.isSendingCode ? (
                      <ActivityIndicator color={colors.primaryText} />
                    ) : (
                      <AppIcon
                        name="arrow.right"
                        size={22}
                        tintColor={flow.isEmailReady ? colors.primaryText : colors.primary}
                      />
                    )}
                  </Pressable>
                </View>
              </View>
              <Text style={styles.hint}>{emailHint(flow.email, flow.isEmailReady)}</Text>
            </View>
          )}
        </Animated.View>
      </View>
    </KeyboardAwareScrollView>
  );
}

function createStyles(colors: AuthColors) {
  return StyleSheet.create({
    page: { alignItems: 'center', paddingHorizontal: 24 },
    column: { width: '100%', maxWidth: 400, gap: 28 },
    section: { gap: 28 },
    heading: { gap: 10 },
    title: {
      fontFamily: fontFamilies.serifMedium,
      fontSize: 36,
      lineHeight: 42,
      letterSpacing: -0.7,
      color: colors.text,
    },
    body: { fontFamily: fontFamilies.sans, fontSize: 15, lineHeight: 23, color: colors.muted },
    strong: { fontWeight: '600', color: colors.text },
    alert: {
      borderRadius: AUTH_RADIUS,
      borderWidth: 1,
      borderColor: withAlpha(colors.danger, 0.35),
      backgroundColor: colors.dangerBackground,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    alertText: {
      fontFamily: fontFamilies.sans,
      fontSize: 14,
      lineHeight: 20,
      color: colors.danger,
    },
    form: { gap: 14 },
    codeForm: { gap: 20 },
    label: { fontFamily: fontFamilies.sans, fontSize: 13, fontWeight: '500', color: colors.text },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 64,
      // A field, not a lozenge: the same 12 the rest of the form and the tiles use. A full pill made
      // the label above and the hint below look like they were floating away from it.
      borderRadius: AUTH_RADIUS,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    // One crisp outline: the border turns green and a single-pixel ring sits right on it. The old
    // 3px halo read as a second capsule around the pill.
    pillFocused: {
      borderColor: colors.primary,
      boxShadow: `0 0 0 1px ${colors.primary}`,
    },
    pillError: { borderColor: colors.danger },
    input: {
      flex: 1,
      height: '100%',
      // Inset from the field's edge by the same 16 the label and hint sit at, so the three lines read
      // as one column instead of the hint floating off to the right of the label.
      paddingStart: 16,
      paddingEnd: 68,
      fontFamily: fontFamilies.serif,
      fontSize: 22,
      letterSpacing: -0.22,
      color: colors.text,
    },
    go: {
      position: 'absolute',
      top: 6,
      end: 6,
      width: 52,
      height: 52,
      borderRadius: AUTH_RADIUS,
    },
    // Before the address is usable the button is a quiet sand disc, not a half-faded green one: dim
    // green on cream reads as broken rather than "not yet". It fills in when the address is ready.
    goIdle: { backgroundColor: colors.panel },
    goReady: { backgroundColor: colors.primary },
    goTouch: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    hint: {
      minHeight: 20,
      fontFamily: fontFamilies.sans,
      fontSize: 13,
      color: colors.muted,
    },
    primary: {
      height: 48,
      borderRadius: AUTH_RADIUS,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    // Same treatment as the send button: sand while the code is short, solid once it can be sent.
    primaryIdle: { backgroundColor: colors.panel },
    primaryPressed: { transform: [{ scale: 0.98 }] },
    primaryLabel: {
      fontFamily: fontFamilies.sans,
      fontSize: 16,
      fontWeight: '600',
      color: colors.primaryText,
    },
    primaryLabelIdle: { color: colors.muted },
    links: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 20,
      marginTop: 6,
    },
    linkButton: { minHeight: 32, justifyContent: 'center' },
    link: { fontFamily: fontFamilies.sans, fontSize: 14, fontWeight: '500', color: colors.primary },
    linkMeasure: { opacity: 0 },
    linkLabel: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
    linkMuted: { color: colors.muted },
  });
}

const AuthWithErrorBoundary = () => (
  <FeatureErrorBoundary featureName="Auth">
    <AuthScreen />
  </FeatureErrorBoundary>
);

export default AuthWithErrorBoundary;

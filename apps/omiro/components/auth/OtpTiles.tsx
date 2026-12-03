import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { fontFamilies } from '~/components/theme';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { normalizeOtp } from '~/services/auth/validation';

import { AUTH_RADIUS, useAuthColors } from './palette';

const CODE_LENGTH = 6;
const TILE_HEIGHT = 60;

export type OtpStatus = 'idle' | 'checking' | 'success' | 'error';

interface OtpTilesProps {
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  status: OtpStatus;
  accessibilityLabel: string;
}

function Caret({ color, animate }: { color: string; animate: boolean }) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!animate || reducedMotion) {
      opacity.set(1);
      return;
    }
    opacity.set(
      withRepeat(
        withSequence(
          withTiming(0, { duration: 450, easing: Easing.linear }),
          withTiming(1, { duration: 450, easing: Easing.linear }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [animate, opacity, reducedMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.caret, { backgroundColor: color }, style]} />;
}

// Six tiles over one hidden field: the tiles are the picture, the field is what the keyboard talks
// to, so paste, autofill and backspace all behave like a normal input. Same grid as the hosted
// login's OTP step.
export function OtpTiles({
  value,
  onChangeText,
  editable,
  status,
  accessibilityLabel,
}: OtpTilesProps) {
  const colors = useAuthColors();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

  // A rejected code clears the tiles, so put the keyboard back: retyping is the next thing to do.
  useEffect(() => {
    if (status === 'error' && editable) {
      inputRef.current?.focus();
    }
  }, [editable, status]);

  const activeIndex = Math.min(value.length, CODE_LENGTH - 1);
  // A rejected code keeps the whole grid red, the focused tile included, until a digit is typed.
  const activeTone = status === 'error' ? colors.danger : colors.primary;
  const tone = status === 'idle' ? colors.border : activeTone;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="none"
      onPress={() => inputRef.current?.focus()}
      style={styles.grid}
      testID="auth-otp-input-container"
    >
      <TextInput
        ref={inputRef}
        autoComplete="one-time-code"
        autoFocus
        caretHidden
        editable={editable}
        keyboardType="number-pad"
        onBlur={() => setFocused(false)}
        onChangeText={(next) => onChangeText(normalizeOtp(next).slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        style={styles.field}
        textContentType="oneTimeCode"
        value={value}
      />
      {Array.from({ length: CODE_LENGTH }, (_, index) => {
        const digit = value[index] ?? '';
        const isActive = focused && editable && index === activeIndex && digit === '';
        return (
          <View
            key={index}
            style={[
              styles.tile,
              { backgroundColor: colors.card, borderColor: tone },
              isActive && { borderColor: activeTone, borderWidth: 2 },
            ]}
          >
            {isActive ? (
              <Caret animate={focused} color={activeTone} />
            ) : (
              <Text style={[styles.digit, { color: colors.text }]}>{digit}</Text>
            )}
          </View>
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', gap: 10 },
  field: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
  tile: {
    flex: 1,
    height: TILE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: AUTH_RADIUS,
  },
  digit: { fontFamily: fontFamilies.serifMedium, fontSize: 28, lineHeight: 34 },
  caret: { width: 2, height: 24, borderRadius: 1 },
});

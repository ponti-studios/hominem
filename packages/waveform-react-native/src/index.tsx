import { requireNativeView } from 'expo';
import { useCallback } from 'react';
import { processColor, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export type VoiceOrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type VoiceOrbInput =
  | { kind: 'none' }
  | { kind: 'microphone' }
  | { kind: 'file'; uri: string };

export type VoiceOrbInputErrorCode = 'microphone-unavailable' | 'file-unavailable' | (string & {});

export interface VoiceOrbErrorEvent {
  code: VoiceOrbInputErrorCode;
  message: string;
}

export interface VoiceOrbProps {
  /** Which motion preset the orb shows; colour is supplied separately. */
  state?: VoiceOrbState;
  /** What feeds the spectrum. Omiro uses `microphone` while listening. */
  input?: VoiceOrbInput;
  /** Side length in points. */
  size?: number;
  /** Dot colour. */
  tint?: string;
  /** Pause drawing/input without unmounting. */
  paused?: boolean;
  /** Optional layout styling for the square container. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Omit for a decorative orb; set to expose it to VoiceOver. */
  accessibilityLabel?: string;
  /** Microphone/engine problems, e.g. permission lost or engine failed to start. */
  onError?: (event: VoiceOrbErrorEvent) => void;
}

interface NativeVoiceOrbProps {
  state: VoiceOrbState;
  inputKind: VoiceOrbInput['kind'];
  uri?: string;
  size: number;
  tint?: ReturnType<typeof processColor>;
  paused: boolean;
  style: StyleProp<ViewStyle>;
  onOrbError?: (event: unknown) => void;
}

const NativeVoiceOrb = requireNativeView<NativeVoiceOrbProps>('WaveformOrb');

function errorFromNative(event: unknown): VoiceOrbErrorEvent {
  if (typeof event === 'object' && event !== null) {
    const source =
      'nativeEvent' in event && typeof event.nativeEvent === 'object' && event.nativeEvent !== null
        ? event.nativeEvent
        : event;
    const code = 'code' in source && typeof source.code === 'string' ? source.code : 'unknown';
    const message =
      'message' in source && typeof source.message === 'string'
        ? source.message
        : 'The voice orb encountered an error.';
    return { code, message };
  }
  return { code: 'unknown', message: 'The voice orb encountered an error.' };
}

export function VoiceOrb({
  state = 'idle',
  input = { kind: 'none' },
  size = 64,
  tint,
  paused = false,
  style,
  testID,
  accessibilityLabel,
  onError,
}: VoiceOrbProps): React.ReactElement {
  const handleError = useCallback(
    (event: unknown) => {
      onError?.(errorFromNative(event));
    },
    [onError],
  );
  const decorative = !accessibilityLabel;

  return (
    <View
      accessibilityElementsHidden={decorative}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessible={Boolean(accessibilityLabel)}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
      pointerEvents="none"
      style={[styles.container, { width: size, height: size }, style]}
      testID={testID}
    >
      <NativeVoiceOrb
        inputKind={input.kind}
        onOrbError={onError ? handleError : undefined}
        paused={paused}
        size={size}
        state={state}
        style={StyleSheet.absoluteFill}
        tint={tint ? processColor(tint) : undefined}
        uri={input.kind === 'file' ? input.uri : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
});

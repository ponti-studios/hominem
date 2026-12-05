import { ActivityIndicator, type StyleProp, Text, type ViewStyle } from 'react-native';

import { hairline, useAppTheme, useStyles } from '~/components/theme';

import { PressableScale } from './pressable-scale';
import { Surface } from './surface';

// Web's button variants. `floating` sits over content on its own surface.
type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'floating';

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  variant?: ButtonVariant;
  testID?: string;
}

const LOADING_OPACITY = 0.7;

export function Button({
  label,
  onPress,
  disabled = false,
  loading = false,
  size = 'md',
  style,
  variant = 'primary',
  testID,
}: ButtonProps) {
  const {
    primary,
    primaryForeground,
    secondary,
    destructive,
    destructiveForeground,
    input,
    foreground,
  } = useAppTheme().colors;

  const variantStyles: Record<
    ButtonVariant,
    { backgroundColor?: string; borderWidth?: number; borderColor?: string }
  > = {
    primary: { backgroundColor: primary },
    secondary: { backgroundColor: secondary },
    destructive: { backgroundColor: destructive },
    outline: { backgroundColor: 'transparent', borderWidth: hairline, borderColor: input },
    ghost: { backgroundColor: 'transparent' },
    floating: { backgroundColor: 'transparent' },
  };

  const textColor: Record<ButtonVariant, string> = {
    primary: primaryForeground,
    secondary: foreground,
    destructive: destructiveForeground,
    outline: foreground,
    ghost: foreground,
    floating: foreground,
  };

  const styles = useStyles((theme) => ({
    button: {
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'stretch',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.md,
    },
    floating: { alignItems: 'center', justifyContent: 'center' },
    smallButton: { paddingHorizontal: 16, height: 36 },
    mediumButton: { paddingHorizontal: 20, height: 48 },
    largeButton: { paddingHorizontal: 24, height: 56 },
    smallText: { ...theme.textVariants.footnote, fontWeight: '600' },
    mediumText: { ...theme.textVariants.body, fontWeight: '600', lineHeight: 20 },
    largeText: { ...theme.textVariants.headline, fontWeight: '600', lineHeight: 22 },
  }));

  const sizeStyle =
    size === 'sm' ? styles.smallButton : size === 'lg' ? styles.largeButton : styles.mediumButton;
  const content = loading ? (
    <ActivityIndicator color={textColor[variant]} size="small" />
  ) : (
    <Text
      style={[
        size === 'sm' ? styles.smallText : size === 'lg' ? styles.largeText : styles.mediumText,
        { color: textColor[variant] },
      ]}
    >
      {label}
    </Text>
  );

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        variant === 'floating' ? null : sizeStyle,
        variantStyles[variant],
        style,
        loading && { opacity: LOADING_OPACITY },
      ]}
      testID={testID}
    >
      {variant === 'floating' ? (
        <Surface style={[styles.floating, sizeStyle]}>{content}</Surface>
      ) : (
        content
      )}
    </PressableScale>
  );
}
